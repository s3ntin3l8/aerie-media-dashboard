"use server";
// ============================================================
// AERIE — admin mutations (server actions). Admin-guarded.
// ============================================================
import { getSessionUser } from "@/lib/session";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { encrypt } from "@/lib/crypto";
import { parseForwardAuthConfig, getForwardAuthConfig, type ForwardAuthConfig } from "@/lib/integrations/forwardAuth";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { IntegrationError } from "@/lib/integrations/http";
import { forgetKeyRefusal } from "@/lib/integrations/keyRefusals";
import { runOperation, safeErrorText } from "@/lib/admin/operations";
import { MAX_NZBGET_KBPS, removeLimits, saveSlowdownSetting, slowdownClients, slowdownSetting } from "@/lib/background/slowdown";
import { resolveOverseerrUserId } from "@/lib/auth/overseerrAccount";
import { alwaysApproved, approvalState, withApproval, type ApprovalKind, type ApprovalRead, type ApprovalSave, type ApprovalState } from "@/lib/admin/autoApprove";
import { setDeploymentSetting, getDeploymentSetting, invalidateRegistryCache, isConfigured, getServiceConfigs, getServiceSecret, configMatchesLogo } from "@/lib/integrations/registry";
import { prometheusInstances, beszelSystems, detectVersion, probeVersion, overseerrUsers, overseerrUpdateUserQuota, matchOverseerrUserId, portainerEndpoints, portainerContainers, portainerRestartContainer, overseerrPermissions, overseerrSetPermissions } from "@/lib/integrations/clients";
import type { OverseerrQuotaSettings } from "@/lib/integrations/clients";

/** Toggle whether a group can see a service. */
export async function setVisibility(serviceId: string, groupName: string, visible: boolean) {
  await requireAdmin();
  await ensureDb();
  await db
    .insert(schema.serviceVisibility)
    .values({ serviceId, groupName, visible })
    .onConflictDoUpdate({ target: [schema.serviceVisibility.serviceId, schema.serviceVisibility.groupName], set: { visible } });
  invalidateRegistryCache();
  revalidatePath("/admin");
}

/** Write a member's movie + TV request quotas to Overseerr. */
export async function setUserOverseerrQuota(userId: string, settings: OverseerrQuotaSettings) {
  await requireAdmin();
  await ensureDb();
  const rows = await db.select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  const email = rows[0]?.email;
  if (!email) throw new Error("User not found");
  const oUsers = await overseerrUsers();
  const oUserId = matchOverseerrUserId(oUsers, email);
  if (oUserId == null) throw new Error("User has no Overseerr account");
  await overseerrUpdateUserQuota(oUserId, settings);
  revalidatePath("/admin");
}

/** For each member, whether their movie and series requests need an OK. Read when the Members
 *  tab opens, deliberately not part of the snapshot. */
export async function getApprovalChoices(): Promise<ApprovalRead> {
  await requireAdmin();
  try {
    await ensureDb();
    if (!(await isConfigured("overseerr")) || !(await getServiceSecret("overseerr"))) {
      return { ok: false, error: "Overseerr isn't set up, so there is nothing to choose yet." };
    }
    const members = await db.select({ id: schema.users.id, email: schema.users.email }).from(schema.users);
    const people = await Promise.all(members.map(async (m): Promise<[string, ApprovalState]> => [m.id, await readApproval(m)]));
    return { ok: true, people: Object.fromEntries(people) };
  } catch (e) {
    console.warn(`[approval] read failed: ${safeErrorText(e)}`);
    return { ok: false, error: "The choices couldn't be read. Try again." };
  }
}

async function readApproval(member: { id: string; email: string }): Promise<ApprovalState> {
  const { id, failed } = await resolveOverseerrUserId(member);
  if (failed) return { status: "unreadable" };
  if (id == null) return { status: "unlinked" };
  try {
    return approvalState(id, await overseerrPermissions(id));
  } catch (e) {
    console.warn(`[approval] permissions read failed: ${safeErrorText(e)}`);
    return { status: "unreadable" };
  }
}

/** A refusal whose text is meant for the admin. */
class ApprovalError extends Error {}

// Both kinds live in one number, so two changes for a person must not read it at the same time.
const approvalQueue = new Map<number, Promise<unknown>>();
function inTurn<T>(key: number, fn: () => Promise<T>): Promise<T> {
  const run = (approvalQueue.get(key) ?? Promise.resolve()).then(fn, fn);
  const settled = run.catch(() => {});
  approvalQueue.set(key, settled);
  void settled.then(() => approvalQueue.get(key) === settled && approvalQueue.delete(key));
  return run;
}

/** Choose whether a member's movie or series requests are approved automatically (stored in Overseerr). */
export async function setAutoApprove({ userId, kind, on }: { userId: string; kind: ApprovalKind; on: boolean }): Promise<ApprovalSave> {
  // Outside the try: a non-admin gets a thrown `forbidden`, not an `ok: false` result.
  await requireAdmin();
  if ((kind !== "movies" && kind !== "series") || typeof on !== "boolean") return { ok: false, error: "That isn't a choice." };
  try {
    await ensureDb();
    const [person] = await db.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
    if (!person) return { ok: false, error: "That person no longer exists." };
    const operation = {
      action: on ? "Approve requests automatically" : "Require an OK for requests",
      serviceId: "overseerr",
      target: `${person.name} (${kind})`,
    };
    const state = await runOperation(operation, () => changeApproval(person, kind, on));
    revalidatePath("/admin");
    return { ok: true, state };
  } catch (e) {
    if (e instanceof ApprovalError) return { ok: false, error: e.message };
    if (e instanceof IntegrationError) return { ok: false, error: `Overseerr didn't accept the change: ${safeErrorText(e)}` };
    console.warn(`[approval] save failed: ${safeErrorText(e)}`);
    return { ok: false, error: "The change couldn't be saved. Try again." };
  }
}

async function changeApproval(person: { id: string; email: string }, kind: ApprovalKind, on: boolean): Promise<ApprovalState> {
  const { id, failed } = await resolveOverseerrUserId(person);
  if (failed) throw new ApprovalError("Their Overseerr account couldn't be read. Nothing was changed.");
  if (id == null) throw new ApprovalError("They have no Overseerr account.");
  return inTurn(id, async () => {
    const before = await overseerrPermissions(id);
    if (alwaysApproved(id, before)) throw new ApprovalError("Overseerr always approves their requests. Nothing was changed.");
    const wanted = withApproval(before, kind, on);
    if (wanted === before) return approvalState(id, before);
    await overseerrSetPermissions(id, wanted);
    let after: number;
    try {
      after = await overseerrPermissions(id);
    } catch {
      throw new ApprovalError("The change was sent, but couldn't be confirmed. Reload to check.");
    }
    if (after !== wanted) throw new ApprovalError("Overseerr didn't keep the change. Reload to see what it holds.");
    return approvalState(id, after);
  });
}

/** Store (encrypted) or clear a service's API key. */
export async function setServiceSecret(serviceId: string, plaintext: string) {
  await requireAdmin();
  await ensureDb();
  if (!plaintext) {
    await db
      .delete(schema.serviceSecrets)
      .where(and(eq(schema.serviceSecrets.serviceId, serviceId), eq(schema.serviceSecrets.kind, "apiKey")));
  } else {
    const enc = encrypt(plaintext);
    await db
      .insert(schema.serviceSecrets)
      .values({ serviceId, kind: "apiKey", iv: enc.iv, authTag: enc.authTag, ciphertext: enc.ciphertext, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: [schema.serviceSecrets.serviceId, schema.serviceSecrets.kind],
        set: { iv: enc.iv, authTag: enc.authTag, ciphertext: enc.ciphertext, updatedAt: new Date() },
      });
  }
  invalidateRegistryCache();
  forgetKeyRefusal(serviceId);
  revalidatePath("/admin");
}

/** Store (encrypted) a service's authentik forward-auth config — a separate `forwardAuth`-kind
 *  secret, so it coexists with the service's own apiKey. (Clearing is a distinct action below,
 *  so no caller-controlled value decides write-vs-delete.) */
export async function setServiceForwardAuth(serviceId: string, config: ForwardAuthConfig) {
  await requireAdmin();
  await ensureDb();
  const json = JSON.stringify(config);
  if (!parseForwardAuthConfig(json)) throw new Error("Invalid forward-auth config");
  const enc = encrypt(json);
  await db
    .insert(schema.serviceSecrets)
    .values({ serviceId, kind: "forwardAuth", iv: enc.iv, authTag: enc.authTag, ciphertext: enc.ciphertext, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: [schema.serviceSecrets.serviceId, schema.serviceSecrets.kind],
      set: { iv: enc.iv, authTag: enc.authTag, ciphertext: enc.ciphertext, updatedAt: new Date() },
    });
  invalidateRegistryCache();
  forgetKeyRefusal(serviceId);
  revalidatePath("/admin");
}

/** A forward-auth config as entered in the Admin edit form: same shape as ForwardAuthConfig but
 *  the password may be blank, meaning "keep the currently stored password". */
export type ForwardAuthInput =
  | { method: "basic"; username: string; password: string }
  | { method: "bearer"; tokenUrl: string; clientId: string; username: string; password: string; scope?: string };

/** Write a service's forward-auth config from the edit form, preserving the stored password when
 *  the admin leaves the password field blank (so editing a non-secret field — username, token URL —
 *  doesn't require re-typing the secret). Throws if the password is blank and nothing is stored. */
export async function mergeServiceForwardAuth(serviceId: string, input: ForwardAuthInput) {
  await requireAdmin();
  await ensureDb();
  let password = input.password;
  if (!password.trim()) {
    const existing = await getForwardAuthConfig(serviceId);
    if (!existing) throw new Error("Forward-auth password is required");
    password = existing.password;
  }
  const config = { ...input, password } as ForwardAuthConfig;
  await setServiceForwardAuth(serviceId, config);
}

/** Remove a service's stored authentik forward-auth config. */
export async function clearServiceForwardAuth(serviceId: string) {
  await requireAdmin();
  await ensureDb();
  await db
    .delete(schema.serviceSecrets)
    .where(and(eq(schema.serviceSecrets.serviceId, serviceId), eq(schema.serviceSecrets.kind, "forwardAuth")));
  invalidateRegistryCache();
  forgetKeyRefusal(serviceId);
  revalidatePath("/admin");
}

export interface ServiceInput {
  id: string;
  name: string;
  cat: string;
  icon: string;
  logoSlug?: string | null;
  host: string;
  baseUrl?: string;
  internalUrl?: string | null;
  embeddable?: boolean;
  central?: boolean;
  centralLabel?: string | null;
  version?: string | null;
  note?: string | null;
  monitoringKey?: string | null;
  lokiQuery?: string | null;
  containerName?: string | null;
  portainerEndpointId?: string | null;
  insecureTls?: boolean;
  active?: boolean;
  keepAlive?: boolean;
}

/** Create or update a service registry entry. */
export async function upsertService(input: ServiceInput) {
  await requireAdmin();
  await ensureDb();
  const values = {
    id: input.id,
    name: input.name,
    cat: input.cat,
    icon: input.icon,
    logoSlug: input.logoSlug ?? null,
    host: input.host,
    baseUrl: input.baseUrl || `https://${input.host}`,
    internalUrl: input.internalUrl?.trim() || null,
    embeddable: input.embeddable ?? false,
    central: input.central ?? false,
    centralLabel: input.centralLabel ?? null,
    version: input.version ?? null,
    note: input.note ?? null,
    monitoringKey: input.monitoringKey ?? null,
    lokiQuery: input.lokiQuery?.trim() || null,
    containerName: input.containerName?.trim() || null,
    portainerEndpointId: input.portainerEndpointId?.trim() || null,
    insecureTls: input.insecureTls ?? false,
    active: input.active ?? true,
    keepAlive: input.keepAlive ?? false,
  };
  await db
    .insert(schema.services)
    .values(values)
    .onConflictDoUpdate({ target: schema.services.id, set: values });
  invalidateRegistryCache();
  forgetKeyRefusal(input.id);
  revalidatePath("/admin");
}

/** True if a service id already exists (used to guard add-mode slug collisions). */
export async function serviceExists(id: string): Promise<boolean> {
  await requireAdmin();
  await ensureDb();
  const rows = await db.select({ id: schema.services.id }).from(schema.services).where(eq(schema.services.id, id)).limit(1);
  return rows.length > 0;
}

/** Remove a service (secrets + visibility cascade via FK). */
export async function deleteService(id: string) {
  await requireAdmin();
  await ensureDb();
  await db.delete(schema.services).where(eq(schema.services.id, id));
  invalidateRegistryCache();
  forgetKeyRefusal(id);
  revalidatePath("/admin");
}

/**
 * Restart a service's container via Portainer (admin-only). Resolves the single configured
 * Portainer instance (an active service carrying the `portainer` logo + a stored token), then
 * the container + endpoint, and calls Portainer's proxied Docker restart endpoint. The control
 * plane is never in the client bundle — this is a server action, not a route — and `write` on
 * the `system` section is checked here, not just hidden in the UI. AERIE never mounts the Docker
 * socket; everything goes through the stored Portainer token.
 *
 * Zero-config by default: the container name falls back to the service **id** (the common compose
 * convention where the container is named after the slug), and when the endpoint isn't pinned we
 * search every endpoint for a container whose Docker name matches (case-insensitively) and restart
 * it by its **exact** name on the endpoint that actually hosts it. This makes the multi-endpoint
 * (Portainer agent) topology work without pinning an endpoint per service, and corrects case
 * (e.g. "jellyfin" → "Jellyfin"). An explicit container name overrides the id (e.g. overseerr's
 * container is "seerr"); pinning both the name and the endpoint takes a direct fast path.
 *
 * Throws a human-readable Error on any gap (no Portainer, container not found) so the caller can
 * surface it in a toast.
 */
export async function restartServiceContainer(serviceId: string): Promise<void> {
  await runOperation({ action: "Restart container", serviceId, section: "system" }, () => restartContainer(serviceId));
}

// Not exported: every "use server" export is callable from the client, unlogged.
async function restartContainer(serviceId: string): Promise<void> {
  const configs = await getServiceConfigs();
  const target = configs.find((c) => c.id === serviceId);
  // `system` write restarts only what the person can see; a hidden service answers like an unknown one.
  const sees = await getServiceAccess(await getSessionUser());
  if (!target || !sees(target)) throw new Error("Service not found");
  // Default the container name to the service id — the common compose convention — so a service
  // whose container matches its slug is restartable with zero per-service config.
  const wantName = target.containerName?.trim() || target.id;

  // The Portainer instance: an active service carrying the portainer logo WITH a stored token
  // (same gate as the snapshot's `portainerOn`, so the button and the action agree — a tokenless
  // portainer-logo service sorted first never shadows a configured one).
  const portainerCandidates = configs.filter((c) => c.active && configMatchesLogo(c, "portainer"));
  let portainerCfg: (typeof portainerCandidates)[number] | undefined;
  let token: string | null = null;
  for (const c of portainerCandidates) {
    const t = await getServiceSecret(c.id);
    if (t) { portainerCfg = c; token = t; break; }
  }
  if (!portainerCfg || !token) {
    throw new Error(portainerCandidates.length ? "Portainer API token is not set" : "Portainer is not configured");
  }

  const pinnedEndpoint = target.portainerEndpointId?.trim() || "";

  // Fast path: admin pinned BOTH an explicit container name and the endpoint → trust it and
  // restart directly (exact intent, one call, no container listing).
  if (target.containerName?.trim() && pinnedEndpoint) {
    await portainerRestartContainer(portainerCfg.id, pinnedEndpoint, wantName);
    return;
  }

  // Otherwise resolve by listing containers: across the pinned endpoint, or every endpoint when
  // none is pinned. Match the wanted name case-insensitively, then restart by the container's
  // EXACT Docker name on the endpoint that hosts it.
  const endpointIds = pinnedEndpoint
    ? [pinnedEndpoint]
    : (await portainerEndpoints(portainerCfg.id)).map((e) => String(e.Id));
  if (endpointIds.length === 0) throw new Error("No Portainer endpoints found");

  const wantLc = wantName.toLowerCase();
  for (const endpointId of endpointIds) {
    const containers = await portainerContainers(portainerCfg.id, endpointId).catch(() => []);
    const match = containers.find((c) => c.Names.some((n) => n.replace(/^\//, "").toLowerCase() === wantLc));
    if (match) {
      const exactName = (match.Names[0] ?? wantName).replace(/^\//, "");
      await portainerRestartContainer(portainerCfg.id, endpointId, exactName);
      return;
    }
  }
  throw new Error(
    pinnedEndpoint
      ? `Container "${wantName}" not found on the pinned Portainer endpoint`
      : `Container "${wantName}" not found on any Portainer endpoint`,
  );
}

/**
 * Detect a service's version from its upstream API using the stored credentials.
 * Writes the result to the DB if found. Returns the detected version or null.
 */
export async function detectServiceVersion(serviceId: string): Promise<string | null> {
  await requireAdmin();
  const version = await detectVersion(serviceId);
  if (version) {
    await ensureDb();
    await db.update(schema.services).set({ version }).where(eq(schema.services.id, serviceId));
    invalidateRegistryCache();
    revalidatePath("/admin");
  }
  return version;
}

/**
 * Transient version probe using explicit credentials — no DB reads or writes.
 * Used by the add-service modal before the service is saved.
 */
export async function probeServiceVersion(baseUrl: string, apiKey: string, idHint: string, insecureTls = false): Promise<string | null> {
  await requireAdmin();
  return probeVersion(baseUrl, apiKey, idHint, insecureTls);
}

/**
 * Test the stored connection for a service without modifying any data.
 * Returns the detected version string on success, null on failure.
 */
export async function testStoredConnection(serviceId: string): Promise<string | null> {
  await requireAdmin();
  const version = await detectVersion(serviceId);
  if (version) {
    await ensureDb();
    await db.update(schema.services).set({ version }).where(eq(schema.services.id, serviceId));
    invalidateRegistryCache();
    revalidatePath("/admin");
  }
  return version;
}

/**
 * Persist the deployment-wide Prometheus instance filter.
 * null → write the all-nodes sentinel ("") which suppresses the env fallback.
 */
export async function setPrometheusInstance(instance: string | null): Promise<void> {
  await requireAdmin();
  if (instance !== null && instance !== "") {
    const known = await prometheusInstances().catch(() => null);
    if (known && !known.includes(instance)) throw new Error(`Unknown Prometheus instance: ${instance}`);
  }
  await setDeploymentSetting("prometheusInstance", instance ?? "");
  revalidatePath("/system");
  revalidatePath("/admin");
}

/** Parse the persisted Traefik dismissed-hosts list (lowercased). Tolerant of malformed JSON. */
async function readTraefikDismissed(): Promise<string[]> {
  try {
    const raw = await getDeploymentSetting("traefikDismissed");
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string").map((h) => h.toLowerCase()) : [];
  } catch {
    return [];
  }
}

/** Hide a Traefik-discovered host from the "Discovered" suggestions panel (persisted, idempotent). */
export async function dismissTraefikHost(host: string): Promise<void> {
  await requireAdmin();
  const h = host.trim().toLowerCase();
  if (!h) return;
  const current = await readTraefikDismissed();
  if (!current.includes(h)) current.push(h);
  await setDeploymentSetting("traefikDismissed", JSON.stringify(current));
  revalidatePath("/admin");
}

/** Restore a previously dismissed Traefik host so it can reappear as a suggestion. */
export async function restoreTraefikHost(host: string): Promise<void> {
  await requireAdmin();
  const h = host.trim().toLowerCase();
  const current = (await readTraefikDismissed()).filter((x) => x !== h);
  await setDeploymentSetting("traefikDismissed", JSON.stringify(current));
  revalidatePath("/admin");
}

/** Select which source fills the System Status metric cards (when both are configured). */
export async function setMetricsSource(source: "prometheus" | "beszel"): Promise<void> {
  await requireAdmin();
  if (source !== "prometheus" && source !== "beszel") throw new Error(`Unknown metrics source: ${source}`);
  await setDeploymentSetting("metricsSource", source);
  revalidatePath("/system");
  revalidatePath("/admin");
}

/** "Slow down downloads while someone watches from outside", and which clients it would slow. */
export async function getSlowdown() {
  await requireAdmin();
  const [setting, clients] = await Promise.all([slowdownSetting(), slowdownClients()]);
  return { ...setting, clients };
}

/** `removed` is false when a limit couldn't be taken off yet; the background job keeps trying. */
export async function setSlowdown(on: boolean, nzbgetKbps: number): Promise<{ removed: boolean }> {
  await requireAdmin();
  if (typeof on !== "boolean" || !Number.isInteger(nzbgetKbps) || nzbgetKbps < 1 || nzbgetKbps > MAX_NZBGET_KBPS) {
    throw new Error("Not a speed limit");
  }
  await saveSlowdownSetting({ on, nzbgetKbps });
  revalidatePath("/admin");
  if (on) return { removed: true };
  return { removed: await removeLimits((op, work) => runOperation(op, work)) };
}

/** Select which source fills the Download Queue panel. */
export async function setQueueSource(source: "arr" | "nzbget" | "qbittorrent"): Promise<void> {
  await requireAdmin();
  if (source !== "arr" && source !== "nzbget" && source !== "qbittorrent") throw new Error(`Unknown queue source: ${source}`);
  await setDeploymentSetting("queueSource", source);
  revalidatePath("/");
}

/**
 * Persist which Beszel system the metric cards display (stores the system id).
 * null → write the sentinel ("") so the picker falls back to the first system.
 */
export async function setBeszelSystem(systemId: string | null): Promise<void> {
  await requireAdmin();
  if (systemId) {
    const known = await beszelSystems().catch(() => null);
    if (known && !known.some((s) => s.id === systemId)) throw new Error(`Unknown Beszel system: ${systemId}`);
  }
  await setDeploymentSetting("beszelSystem", systemId ?? "");
  revalidatePath("/system");
  revalidatePath("/admin");
}
