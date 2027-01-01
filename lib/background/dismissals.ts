// ============================================================
// AERIE — job `dismissals`: forget a dismissed problem that is over (server-only)
// So that the next one like it shows again. Nothing is read while nobody
// has dismissed anything, and only the sources of what they did. A source
// that can't be read says nothing: its problems stay dismissed.
// ============================================================
import "server-only";
import { readDisks } from "@/lib/background/disks";
import type { Job } from "@/lib/background/scheduler";
import { jobState } from "@/lib/background/state";
import { allDismissals, forgetDismissals } from "@/lib/data/dismissals";
import { findHealth } from "@/lib/data/gatusMatch";
import { arrHealth } from "@/lib/integrations/clients/arr";
import { gatusChecks } from "@/lib/integrations/clients/gatus";
import { listenarrHealth } from "@/lib/integrations/clients/service-meta";
import { traefikRoutes } from "@/lib/integrations/clients/traefik";
import { isKeyAccepted } from "@/lib/integrations/keyRefusals";
import { getServiceConfigs, type ServiceConfig } from "@/lib/integrations/registry";
import { certKey, diskPct, isWarning, warningKey } from "@/lib/systemProblems";
import type { HealthIssue } from "@/lib/types";

export const READ_MS = 5 * 60_000;
/** A disk is over below this: further than the card's own limit, so that 90% doesn't come and go. */
export const DISK_OVER_PCT = 88;
/** Warnings and certificates: gone for this long. A service that has just started reports none for a while. */
export const GONE_MS = 24 * 3_600_000;
/** The most one reading adds to that: time in which nothing was read doesn't count. */
const STEP_MS = 2 * READ_MS;

interface Gone {
  /** For how long it has been seen missing, in a row. */
  ms: number;
  /** When it was last seen missing. */
  at: number;
}

const HEALTH: Record<string, () => Promise<HealthIssue[]>> = {
  sonarr: () => arrHealth("sonarr", { stale: false }),
  radarr: () => arrHealth("radarr", { stale: false }),
  listenarr: () => listenarrHealth({ stale: false }),
};

/** `service:plex` and `warning:sonarr:…` name their service right after the kind. */
const kindOf = (key: string) => key.slice(0, key.indexOf(":"));
const restOf = (key: string) => key.slice(key.indexOf(":") + 1);
const serviceOf = (key: string) => restOf(key).split(":", 1)[0];

/** What a source says about a key; undefined: nothing, for now. */
type Answer = "there" | "missing" | "over" | undefined;
type Ask = (key: string) => Answer;
const SILENT: Ask = () => undefined;

const read = async (source: () => Promise<Ask>): Promise<Ask> => {
  try {
    return await source();
  } catch {
    return SILENT;
  }
};

async function services(configs: ServiceConfig[]): Promise<Ask> {
  const checks = await gatusChecks();
  return (key) => {
    const config = configs.find((c) => c.id === restOf(key));
    return config && findHealth(checks, config)?.beats.at(-1) === 1 ? "over" : "there";
  };
}

async function disks(configs: ServiceConfig[]): Promise<Ask> {
  const found = await readDisks(configs.filter((c) => c.active));
  const all = [...found.disks, ...found.sources.flatMap((s) => s.disks)];
  return (key) => {
    const disk = all.find((d) => d.name === restOf(key));
    return disk && (diskPct(disk) < DISK_OVER_PCT ? "over" : "there");
  };
}

async function warnings(configs: ServiceConfig[], keys: string[]): Promise<Ask> {
  const known = new Map<string, Set<string>>();
  const ids = [...new Set(keys.map(serviceOf))].filter((id) => HEALTH[id] && configs.some((c) => c.id === id && c.active));
  await Promise.all(
    ids.map(async (id) => {
      const issues = await HEALTH[id]().catch(() => null);
      if (issues) known.set(id, new Set(issues.filter(isWarning).map(warningKey)));
    }),
  );
  return (key) => {
    const now = known.get(serviceOf(key));
    return now && (now.has(key) ? "there" : "missing");
  };
}

async function certs(configs: ServiceConfig[]): Promise<Ask> {
  const routes = await traefikRoutes({ complete: true });
  // A Traefik whose certificates can't be read still lists its routes, all without one.
  const unread = [...new Set(routes.map((r) => r.via))].some((via) => {
    const own = routes.filter((r) => r.via === via && r.tls);
    return own.length > 0 && !own.some((r) => r.cert);
  });
  if (unread || routes.length === 0) return SILENT;
  const hosts = new Set(configs.filter((c) => c.active).map((c) => c.host.toLowerCase()));
  const now = new Set(routes.flatMap((r) => (r.cert && r.hosts.some((h) => hosts.has(h.toLowerCase())) ? [certKey(r.cert)] : [])));
  return (key) => (now.has(key) ? "there" : "missing");
}

async function run(signal: AbortSignal): Promise<void> {
  const people = await allDismissals();
  if (people.length === 0) return;
  const state = jobState("dismissals", signal);
  const now = Date.now();
  if (now - ((await state.get<number>("read")) ?? 0) < READ_MS) return;
  const configs = await getServiceConfigs();
  // Empty also when they can't be read.
  if (configs.length === 0) return;
  await state.set("read", now);

  /** Each dismissed problem, and when it was last dismissed. */
  const keys = new Map<string, number>();
  for (const d of people.flatMap((p) => p.list)) keys.set(d.key, Math.max(keys.get(d.key) ?? 0, Date.parse(d.at) || 0));
  const ofKind = (kind: string) => [...keys.keys()].filter((key) => kindOf(key) === kind);
  const ask = async (kind: string, source: (own: string[]) => Promise<Ask>): Promise<[string, Ask]> => {
    const own = ofKind(kind);
    return [kind, own.length > 0 ? await read(() => source(own)) : SILENT];
  };
  const answers = new Map(
    await Promise.all([
      ask("service", () => services(configs)),
      ask("key", async () => (key) => (isKeyAccepted(restOf(key)) ? "over" : "there")),
      ask("disk", () => disks(configs)),
      ask("warning", (own) => warnings(configs, own)),
      ask("cert", () => certs(configs)),
    ]),
  );

  const gone = await state.entries<Gone>("gone:");
  const over = new Set<string>();
  for (const [key, dismissedAt] of keys) {
    const answer = answers.get(kindOf(key))?.(key);
    const seen = gone.get(`gone:${key}`);
    if (answer === "over") over.add(key);
    if (answer === "there" && seen) await state.delete(`gone:${key}`);
    if (answer !== "missing") continue;
    // Counted for an earlier dismissal of the same problem: it was there again since.
    const before = seen && seen.at >= dismissedAt ? seen : { ms: 0, at: now };
    const ms = before.ms + Math.min(Math.max(now - before.at, 0), STEP_MS);
    if (ms >= GONE_MS) over.add(key);
    else await state.set(`gone:${key}`, { ms, at: now } satisfies Gone);
  }

  const until = new Date(now).toISOString();
  for (const { userId, list } of people) {
    if (!list.some((d) => over.has(d.key))) continue;
    signal.throwIfAborted();
    await forgetDismissals(userId, over, until);
  }
  // Nothing is kept about a problem that nobody has dismissed any more.
  for (const key of gone.keys()) {
    const problem = key.slice("gone:".length);
    if (!keys.has(problem) || over.has(problem)) await state.delete(key);
  }
}

export const dismissalsJob: Job = { name: "dismissals", run };
