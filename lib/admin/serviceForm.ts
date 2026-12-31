// ============================================================
// AERIE — a service as Admin edits it (pure, client-safe)
// The form's values, how they are read from a service and what is
// sent to the server actions when it is saved.
// ============================================================
import { matchPreset } from "@/lib/servicePresets";
import { defaultVisibleToMembers } from "@/lib/visibility";
import type { Category, Service, TraefikRoute } from "@/lib/types";

export type Scheme = "https" | "http";

export interface ServiceForm {
  name: string;
  cat: string;
  icon: string;
  logoSlug: string;
  scheme: Scheme;
  host: string;
  internalScheme: Scheme;
  internalUrl: string;
  insecureTls: boolean;
  version: string;
  embeddable: boolean;
  keepAlive: boolean;
  active: boolean;
  central: boolean;
  centralLabel: string;
  note: string;
  /** Never filled from the server: empty keeps the stored key. */
  apiKey: string;
  monitoringKey: string;
  lokiQuery: string;
  containerName: string;
  portainerEndpointId: string;
  // Forward-auth (authentik): sign-in THROUGH a reverse-proxy outpost. "" = none or keep,
  // "remove" = clear what is stored. The password is blank-means-keep, like apiKey.
  forwardAuthMethod: "" | "basic" | "bearer" | "remove";
  forwardAuthTokenUrl: string;
  forwardAuthClientId: string;
  forwardAuthUsername: string;
  forwardAuthPassword: string;
  forwardAuthScope: string;
}

export const BLANK_SERVICE: ServiceForm = {
  name: "",
  cat: "stream",
  icon: "dns",
  logoSlug: "",
  scheme: "https",
  host: "",
  internalScheme: "http",
  internalUrl: "",
  insecureTls: false,
  version: "",
  embeddable: true,
  keepAlive: false,
  active: true,
  central: false,
  centralLabel: "",
  note: "",
  apiKey: "",
  monitoringKey: "",
  lokiQuery: "",
  containerName: "",
  portainerEndpointId: "",
  forwardAuthMethod: "",
  forwardAuthTokenUrl: "",
  forwardAuthClientId: "",
  forwardAuthUsername: "",
  forwardAuthPassword: "",
  forwardAuthScope: "",
};

/** The id a new service gets from its name. */
export const serviceSlug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** `/admin/services/new` is the page for adding, so no service can have this id. */
export const RESERVED_SERVICE_ID = "new";

export const servicePagePath = (id: string) => `/admin/services/${encodeURIComponent(id)}`;

const isIconName = (s: string) => /^[a-z_]+$/.test(s);

/** "http://host:port" as scheme and rest; an address without a scheme gets `fallback`. */
export function splitAddress(address: string, fallback: Scheme): { scheme: Scheme; rest: string } {
  const m = /^\s*(https?):\/\/(.*)$/i.exec(address);
  return m ? { scheme: m[1].toLowerCase() as Scheme, rest: m[2] } : { scheme: fallback, rest: address };
}

export function formFromService(s: Service): ServiceForm {
  const internal = splitAddress(s.internalUrl?.trim() ?? "", "http");
  const fa = s.forwardAuthConfig;
  return {
    ...BLANK_SERVICE,
    name: s.name,
    cat: s.cat,
    icon: s.icon,
    logoSlug: s.logoSlug ?? "",
    scheme: s.scheme,
    host: s.host,
    internalScheme: internal.scheme,
    internalUrl: internal.rest,
    insecureTls: s.insecureTls ?? false,
    version: s.version || "",
    embeddable: s.embeddable,
    keepAlive: s.keepAlive,
    active: s.active,
    central: Boolean(s.central),
    centralLabel: s.centralLabel || "",
    note: s.note || "",
    monitoringKey: s.monitoringKey ?? "",
    lokiQuery: s.lokiQuery ?? "",
    containerName: s.containerName ?? "",
    portainerEndpointId: s.portainerEndpointId ?? "",
    forwardAuthMethod: fa?.method ?? "",
    forwardAuthTokenUrl: fa?.tokenUrl ?? "",
    forwardAuthClientId: fa?.clientId ?? "",
    forwardAuthUsername: fa?.username ?? "",
    forwardAuthScope: fa?.scope ?? "",
  };
}

/** The internal address as stored: a full URL, or null when left empty. */
export function internalAddress(form: ServiceForm): string | null {
  const rest = form.internalUrl.trim();
  return rest ? `${form.internalScheme}://${rest}` : null;
}

/** What `upsertService` gets. */
export function serviceInput(id: string, form: ServiceForm) {
  return {
    id,
    name: form.name.trim(),
    cat: form.cat,
    icon: isIconName(form.icon) ? form.icon : "dns",
    logoSlug: form.logoSlug || null,
    host: form.host.trim(),
    baseUrl: `${form.scheme}://${form.host.trim()}`,
    internalUrl: internalAddress(form),
    embeddable: form.embeddable,
    keepAlive: form.keepAlive,
    active: form.active,
    central: form.central,
    centralLabel: form.central ? form.centralLabel || null : null,
    version: form.version || null,
    note: form.note || null,
    monitoringKey: form.monitoringKey || null,
    lokiQuery: form.lokiQuery || null,
    containerName: form.containerName || null,
    portainerEndpointId: form.portainerEndpointId || null,
    insecureTls: form.insecureTls,
  };
}

/** What `mergeServiceForwardAuth` gets, for a form whose method is basic or bearer. */
export function forwardAuthInput(form: ServiceForm) {
  const username = form.forwardAuthUsername.trim();
  const password = form.forwardAuthPassword;
  if (form.forwardAuthMethod !== "bearer") return { method: "basic" as const, username, password };
  return {
    method: "bearer" as const,
    tokenUrl: form.forwardAuthTokenUrl.trim(),
    clientId: form.forwardAuthClientId.trim(),
    username,
    password,
    scope: form.forwardAuthScope.trim() || undefined,
  };
}

/** The (non-secret) forward-auth config the server will hold after saving `form`. */
function forwardAuthAfter(form: ServiceForm, prior: Service["forwardAuthConfig"]): Service["forwardAuthConfig"] {
  if (form.forwardAuthMethod === "remove") return undefined;
  if (!form.forwardAuthMethod) return prior;
  const { password: _secret, ...config } = forwardAuthInput(form);
  return config.method === "bearer"
    ? { ...config, tokenUrl: config.tokenUrl || undefined, clientId: config.clientId || undefined }
    : config;
}

/** The service as it will read after saving, so the screen doesn't wait for the next poll. */
export function savedService(id: string, form: ServiceForm, prior: Service | null, portainerConfigured: boolean): Service {
  const input = serviceInput(id, form);
  return {
    ...(prior ?? { status: "unknown" as const, uptime: 0, ms: 0, beats: [] }),
    id,
    name: input.name,
    cat: input.cat as Category,
    icon: input.icon,
    logoSlug: input.logoSlug ?? undefined,
    host: input.host,
    scheme: form.scheme,
    internalUrl: input.internalUrl ?? undefined,
    insecureTls: input.insecureTls,
    embeddable: input.embeddable,
    keepAlive: input.keepAlive,
    active: input.active,
    central: input.central,
    centralLabel: input.centralLabel ?? undefined,
    version: form.version || prior?.version || "",
    note: form.note || "",
    monitoringKey: input.monitoringKey ?? undefined,
    lokiQuery: input.lokiQuery ?? undefined,
    containerName: input.containerName ?? undefined,
    portainerEndpointId: input.portainerEndpointId ?? undefined,
    canRestart: input.active && portainerConfigured,
    hasSecret: Boolean(prior?.hasSecret || form.apiKey.trim()),
    forwardAuthConfig: forwardAuthAfter(form, prior?.forwardAuthConfig),
    keyRefused: undefined,
  };
}

/** Who sees a new service until someone chooses: the category decides for friends. */
export function newVisibility(groups: { name: string }[], adminGroup: string, cat: string): Record<string, boolean> {
  const vis: Record<string, boolean> = {};
  for (const g of groups) vis[g.name] = g.name !== "guests";
  vis.friends = defaultVisibleToMembers(cat as Category);
  vis[adminGroup] = true;
  return vis;
}

/** What is known about an address Traefik routes: a name from its first label, and that preset's looks. */
export function foundPrefill(host: string, tls: boolean): Partial<ServiceForm> {
  const label = host.split(":")[0].split(".")[0];
  const preset = matchPreset(label);
  return {
    name: label,
    host,
    scheme: tls ? "https" : "http",
    cat: preset?.cat ?? "infra",
    icon: preset?.icon ?? "dns",
    logoSlug: preset?.logoSlug ?? "",
  };
}

export function foundServicePath(route: Pick<TraefikRoute, "hosts" | "tls">): string {
  const query = new URLSearchParams({ host: route.hosts[0] });
  if (route.tls) query.set("tls", "1");
  return `/admin/services/new?${query}`;
}

/** The address in a `new` page's query. Anything that doesn't look like a host is ignored. */
export function prefillFromQuery(query: { host?: string | string[]; tls?: string | string[] }): Partial<ServiceForm> | undefined {
  const { host, tls } = query;
  if (typeof host !== "string" || host.length > 253 || !/^[a-z0-9_-]+(\.[a-z0-9_-]+)*(:\d{1,5})?$/i.test(host)) return undefined;
  return foundPrefill(host, tls === "1");
}
