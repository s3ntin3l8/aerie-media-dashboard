// ============================================================
// AERIE — job `slowdown`: slower downloads while someone watches from outside (server-only)
// Off unless an admin turns it on. After a minute of a stream over the internet,
// qBittorrent's alternative limits are turned on and NZBGet gets its limit; after
// 5 minutes without one they are removed. What Aerie set is recorded before it is
// sent. A limit that isn't what Aerie set was changed by a person: it stays, and
// Aerie only forgets about its own. A change that is refused is tried again every
// minute, but the job logs the same failure only once, until the change works.
// ============================================================
import "server-only";
import { runOperationFor, safeErrorText, type Operation } from "@/lib/admin/operations";
import { errorText, INTERVAL_MS, type Job } from "@/lib/background/scheduler";
import { jobState } from "@/lib/background/state";
import { nzbgetSetSpeedLimit, nzbgetSpeedLimit, qbittorrentAltLimits, qbittorrentSetAltLimits } from "@/lib/integrations/clients/download";
import { jellyfinNowPlaying } from "@/lib/integrations/clients/jellyfin";
import { tautulliActivity } from "@/lib/integrations/clients/tautulli";
import { getDeploymentSetting, getServiceConfigs, getServiceSecret, setDeploymentSetting } from "@/lib/integrations/registry";
import type { NowPlaying } from "@/lib/types";

/** How long a stream has to run before downloads slow down, and how long without one before they don't. */
export const START_MS = 60_000;
export const STOP_MS = 5 * 60_000;
/** With no list of streams for this long, Aerie removes its limits. */
export const BLIND_MS = 15 * 60_000;

export const DEFAULT_NZBGET_KBPS = 5000;
/** NZBGet counts the limit in bytes in a 32-bit number. */
export const MAX_NZBGET_KBPS = 2_000_000;

const JOB = "slowdown";
const SETTING = "slowDownloads";
/** Who the log names for what the job does itself. */
const AERIE = "Aerie";

export interface SlowdownSetting {
  on: boolean;
  nzbgetKbps: number;
}

export async function slowdownSetting(): Promise<SlowdownSetting> {
  const off = { on: false, nzbgetKbps: DEFAULT_NZBGET_KBPS };
  try {
    const stored = JSON.parse((await getDeploymentSetting(SETTING)) ?? "null") as Partial<SlowdownSetting> | null;
    return { on: stored?.on === true, nzbgetKbps: stored?.nzbgetKbps || off.nzbgetKbps };
  } catch {
    return off;
  }
}

export const saveSlowdownSetting = (setting: SlowdownSetting): Promise<void> => setDeploymentSetting(SETTING, JSON.stringify(setting));

// ── the two clients ────────────────────────────────────────

type ClientId = "nzbget" | "qbittorrent";

interface Client {
  id: ClientId;
  read: () => Promise<number>;
  write: (value: number) => Promise<void>;
  /** What Aerie sets. */
  target: (setting: SlowdownSetting) => number;
  /** Whether setting `target` would make downloads slower than `current` does. */
  slower: (target: number, current: number) => boolean;
}

const CLIENTS: Client[] = [
  {
    id: "nzbget",
    read: nzbgetSpeedLimit,
    write: nzbgetSetSpeedLimit,
    target: (s) => s.nzbgetKbps,
    // A stricter limit that is there already stays.
    slower: (target, current) => current === 0 || target < current,
  },
  {
    id: "qbittorrent",
    read: qbittorrentAltLimits,
    write: (v) => qbittorrentSetAltLimits(v ? 1 : 0),
    target: () => 1,
    slower: (_target, current) => current === 0,
  },
];

/** The download clients that can be slowed. NZBGet may run without a password, qBittorrent can't. */
export async function slowdownClients(): Promise<Record<ClientId, boolean>> {
  const configs = await getServiceConfigs();
  const active = (id: string) => configs.some((c) => c.id === id && c.active);
  return {
    nzbget: active("nzbget"),
    qbittorrent: active("qbittorrent") && (await getServiceSecret("qbittorrent")) !== null,
  };
}

/** Whether Aerie still has an address (and for qBittorrent a password) for it, switched off or not. */
async function known(id: ClientId): Promise<boolean> {
  if (!(await getServiceConfigs()).some((c) => c.id === id)) return false;
  return id === "nzbget" || (await getServiceSecret(id)) !== null;
}

// ── what Aerie remembers per client ────────────────────────

type Limit =
  /** A person changed it while Aerie had it on: hands off until nobody has watched for a while. */
  | { phase: "theirs" }
  /** `set` is Aerie's value, `before` what was there, `was` Aerie's value before a change of the setting. */
  | { phase: "sending" | "on" | "lifting"; set: number; before: number; was?: number };

type State = ReturnType<typeof jobState>;
type Log = (op: Operation, send: () => Promise<void>) => Promise<void>;

const key = (client: Client) => `client:${client.id}`;
/** Not under `client:`, which downloadsSlowed() reads as limits. */
const failureKey = (serviceId: string) => `failed:${serviceId}`;

/** The failure the job logged last for a client. */
interface Failure {
  action: string;
  error: string;
}

/** What the record means now that the client says `current`. */
async function reconcile(client: Client, limit: Limit, current: number, state: State): Promise<Limit | undefined> {
  if (limit.phase === "theirs") return limit;
  const { set, before, was, phase } = limit;
  // A change whose answer was lost did work: its next failure is news again.
  if ((phase === "sending" && current === set) || (phase === "lifting" && current === before)) await state.delete(failureKey(client.id));
  let next: Limit | undefined;
  if (current === set) next = phase === "sending" ? { phase: "on", set, before } : limit;
  // Recorded, but it never arrived.
  else if (phase === "sending" && current === (was ?? before)) next = was === undefined ? undefined : { phase: "on", set: was, before };
  // Removed, but not yet forgotten.
  else if (phase === "lifting" && current === before) next = undefined;
  else next = { phase: "theirs" };
  if (next === undefined) await state.delete(key(client));
  else if (next !== limit) await state.set(key(client), next);
  return next;
}

async function lift(client: Client, limit: Extract<Limit, { set: number }>, state: State, log: Log): Promise<void> {
  await state.set(key(client), { ...limit, phase: "lifting" } satisfies Limit);
  await log({ action: "Lift download limit", serviceId: client.id }, () => client.write(limit.before));
  await state.delete(key(client));
  await state.delete(failureKey(client.id));
}

async function send(client: Client, set: number, before: number, was: number | undefined, state: State, log: Log): Promise<void> {
  // Recorded first: a crash in between must not leave a limit on that Aerie doesn't know about.
  await state.set(key(client), { phase: "sending", set, before, ...(was !== undefined && { was }) } satisfies Limit);
  await log({ action: "Slow down downloads", serviceId: client.id }, () => client.write(set));
  await state.set(key(client), { phase: "on", set, before } satisfies Limit);
  await state.delete(failureKey(client.id));
}

/**
 * `on`: slow this client down. `off`: remove Aerie's limit. `keep`: change nothing, but finish a removal.
 * `forget` also drops the note that a person took over.
 */
async function step(client: Client, want: "on" | "off" | "keep", forget: boolean, setting: SlowdownSetting, state: State, log: Log): Promise<void> {
  let limit = await state.get<Limit>(key(client));
  if (limit?.phase === "theirs") {
    if (forget) await state.delete(key(client));
    return;
  }
  if (!limit && want !== "on") return;
  // Taken out of Aerie: nothing to talk to. The record stays, so the limit comes off if it is added again.
  if (!(await known(client.id))) return;
  // Read before every change: what a person set in the meantime stays.
  const current = await client.read();
  if (limit) limit = await reconcile(client, limit, current, state);
  if (limit?.phase === "theirs") {
    if (forget) await state.delete(key(client));
    return;
  }
  if (want === "off" || (want === "keep" && limit?.phase === "lifting")) {
    if (limit) await lift(client, limit, state, log);
    return;
  }
  if (want !== "on") return;
  const target = client.target(setting);
  if (!limit) {
    if (client.slower(target, current)) await send(client, target, current, undefined, state, log);
  } else if (limit.set !== target) {
    // The limit in the setting was changed while it is on.
    if (client.slower(target, limit.before)) await send(client, target, limit.before, limit.set, state, log);
    else await lift(client, limit, state, log);
  } else if (limit.phase !== "on") {
    await state.set(key(client), { ...limit, phase: "on" } satisfies Limit);
  }
}

/** Each client on its own: one that doesn't answer doesn't stop the other, and is tried again. */
async function stepAll(
  wants: (client: Client) => "on" | "off" | "keep",
  forget: boolean,
  setting: SlowdownSetting,
  state: State,
  log: Log,
): Promise<boolean> {
  const done = await Promise.all(
    CLIENTS.map(async (client) => {
      try {
        await step(client, wants(client), forget, setting, state, log);
        return true;
      } catch (e) {
        console.warn(`[background] "${JOB}": ${client.id}: ${errorText(e)}`);
        return false;
      }
    }),
  );
  return done.every(Boolean);
}

// The job and the setting's action are loaded as separate modules, so the lock is per process.
const shared = globalThis as typeof globalThis & { __aerieSlowdown?: Promise<unknown> };

/** One at a time: turning the setting off must not overlap a run that turns a limit on. */
function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const result = (shared.__aerieSlowdown ?? Promise.resolve()).then(work);
  shared.__aerieSlowdown = result.catch(() => {});
  return result;
}

/** Remove Aerie's limits now. False when a client couldn't be reached: the job tries again. */
export function removeLimits(log: Log): Promise<boolean> {
  return exclusive(async () => {
    const state = jobState(JOB);
    await state.delete("watch");
    return stepAll(() => "off", true, await slowdownSetting(), state, log);
  });
}

/** Whether a download client is slowed by Aerie right now. */
export async function downloadsSlowed(): Promise<boolean> {
  try {
    const [limits, configs] = await Promise.all([jobState(JOB).entries<Limit>("client:"), getServiceConfigs()]);
    return [...limits].some(([k, l]) => l.phase === "on" && configs.some((c) => c.active && `client:${c.id}` === k));
  } catch {
    return false;
  }
}

// ── who is watching ────────────────────────────────────────

/** Audiobookshelf doesn't say where someone listens from, so it isn't asked. */
const outside = (s: NowPlaying) => !s.paused && (s.location ? s.location !== "lan" : s.local === false);

/** Is someone watching from outside? `null` when a list of streams can't be read and no other shows one. */
async function outsideViewer(): Promise<boolean | null> {
  const configs = await getServiceConfigs();
  const reads = [
    { id: "tautulli", read: async () => (await tautulliActivity()).sessions },
    { id: "jellyfin", read: jellyfinNowPlaying },
  ];
  let unread = false;
  const found = await Promise.all(
    reads.map(async ({ id, read }) => {
      if (!configs.some((c) => c.id === id && c.active) || (await getServiceSecret(id)) === null) return false;
      try {
        return (await read()).some(outside);
      } catch (e) {
        console.warn(`[background] "${JOB}": streams of ${id} not read: ${errorText(e)}`);
        unread = true;
        return false;
      }
    }),
  );
  return found.some(Boolean) ? true : unread ? null : false;
}

interface Watch {
  /** Since when there has been a stream from outside without a break. */
  since?: number;
  lastSeen?: number;
  unreadSince?: number;
}

async function check(signal: AbortSignal): Promise<void> {
  const state = jobState(JOB, signal);
  const setting = await slowdownSetting();
  // Sent first, logged after: whether a failure is a repeat shows only once it has happened.
  const log: Log = async (op, work) => {
    signal.throwIfAborted();
    try {
      await work();
    } catch (e) {
      const failure: Failure = { action: op.action, error: safeErrorText(e) };
      const last = await state.get<Failure>(failureKey(op.serviceId));
      if (last?.action !== failure.action || last.error !== failure.error) {
        await runOperationFor(AERIE, op, () => Promise.reject(e)).catch(() => {});
        await state.set(failureKey(op.serviceId), failure);
      }
      throw e;
    }
    await runOperationFor(AERIE, op, async () => {});
  };
  if (!setting.on) {
    // Whatever couldn't be removed when it was turned off.
    await state.delete("watch");
    await stepAll(() => "off", true, setting, state, log);
    return;
  }

  const watching = await outsideViewer();
  const before = (await state.get<Watch>("watch")) ?? {};
  const now = Date.now();
  if (watching === null) {
    const unreadSince = before.unreadSince ?? now;
    await state.set("watch", { ...before, unreadSince } satisfies Watch);
    await stepAll(() => (now - unreadSince >= BLIND_MS ? "off" : "keep"), false, setting, state, log);
    return;
  }

  // Only an unbroken run counts: after a gap (streams unread, a restart) the minute starts again.
  const unbroken = before.unreadSince === undefined && before.lastSeen !== undefined && now - before.lastSeen <= 2 * INTERVAL_MS;
  const since = watching ? ((unbroken && before.since) || now) : undefined;
  const lastSeen = watching ? now : before.lastSeen;
  await state.set("watch", { since, lastSeen } satisfies Watch);
  const gone = !watching && (lastSeen === undefined || now - lastSeen >= STOP_MS);
  const due = since !== undefined && now - since >= START_MS;
  const connected = due ? await slowdownClients() : null;
  await stepAll((c) => (gone ? "off" : connected?.[c.id] ? "on" : "keep"), gone, setting, state, log);
}

export const slowdownJob: Job = { name: JOB, run: (signal) => exclusive(async () => check(signal)) };
