// ============================================================
// AERIE — job `disks`: a disk at 90% and at 95% (server-only)
// The disks System shows: the active server figures plus Radarr/Sonarr,
// each disk once. A disk missing from a reading keeps what is known of it.
// It also records each disk once a day in `disk_history`, for the forecast
// (lib/data/diskForecast.ts).
// ============================================================
import "server-only";
import { lt } from "drizzle-orm";
import { errorText, type Job } from "@/lib/background/scheduler";
import { jobState } from "@/lib/background/state";
import { utcDay } from "@/lib/data/diskForecast";
import { db, schema } from "@/lib/db/client";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { storedViewers } from "@/lib/auth/storedViewer";
import { atLeast } from "@/lib/auth/sections";
import { hiddenServices } from "@/lib/data/redact";
import { fmtBytes } from "@/lib/format";
import { arrDiskSpace } from "@/lib/integrations/clients/arr";
import { beszelMetrics, prometheusDisks } from "@/lib/integrations/clients/monitoring";
import { getAllServiceSecrets, getDeploymentSetting, getServiceConfigs, type ServiceConfig } from "@/lib/integrations/registry";
import { notify } from "@/lib/notifications/send";
import { DISK_CRITICAL_PCT, DISK_FULL_PCT, diskPct, systemDisks, type Disk, type HostDisks } from "@/lib/systemProblems";
import type { StorageMount } from "@/lib/types";

/** How many days of `disk_history` are kept. */
export const HISTORY_DAYS = 180;
/** A limit counts as new only after the disk dropped this far below it. */
const REARM_POINTS = 2;
type Level = 0 | typeof DISK_FULL_PCT | typeof DISK_CRITICAL_PCT;

interface Seen {
  /** Every path this disk was seen under: sources name it differently. */
  names: string[];
  total: number;
  used: number;
  /** The highest limit reported (or found at first sight) and not yet left. */
  level: Level;
}

export function diskLevel(before: Level, pct: number): Level {
  for (const limit of [DISK_CRITICAL_PCT, DISK_FULL_PCT] as const) {
    if (pct >= limit || (before >= limit && pct > limit - REARM_POINTS)) return limit;
  }
  return 0;
}

interface Source {
  id: string;
  disks: Disk[];
}

const attempt = async <T>(read: () => Promise<T>): Promise<T | null> => {
  try {
    return await read();
  } catch {
    return null;
  }
};

/** Each source that answered, and the disks of all of them as System lists them. */
export async function readDisks(configs: ServiceConfig[]): Promise<{ sources: Source[]; disks: Disk[] }> {
  const [secrets, setting] = await Promise.all([getAllServiceSecrets("apiKey"), getDeploymentSetting("metricsSource")]);
  const on = (id: string) => configs.some((c) => c.id === id);
  const has = (id: string) => on(id) && secrets.has(id);
  // As the snapshot picks it: Beszel when chosen or alone, Prometheus otherwise.
  const metrics = setting === "beszel" && has("beszel") ? "beszel" : on("prometheus") ? "prometheus" : has("beszel") ? "beszel" : null;
  const [host, ...arr] = await Promise.all([
    metrics
      ? attempt<HostDisks>(async () => (metrics === "beszel" ? beszelMetrics() : { filesystems: await prometheusDisks() }))
      : null,
    ...(["sonarr", "radarr"] as const).map((id) => (has(id) ? attempt(() => arrDiskSpace(id)) : null)),
  ]);

  const sources: Source[] = [];
  const hostDisks = host ? systemDisks(host, []) : [];
  if (metrics && hostDisks.length > 0) sources.push({ id: metrics, disks: hostDisks });
  const mounts = new Map<string, StorageMount>();
  arr.forEach((list, i) => {
    if (!list?.length) return;
    sources.push({ id: i === 0 ? "sonarr" : "radarr", disks: systemDisks(null, list) });
    for (const m of list) if (!mounts.has(m.path)) mounts.set(m.path, m);
  });
  return { sources, disks: systemDisks(host, [...mounts.values()]) };
}

const close = (a: number, b: number, total: number) => Math.abs(a - b) <= total * 0.01;
/** The rule systemDisks() uses for "the same disk". */
const sameDisk = (a: Disk, b: Disk) =>
  a.name === b.name || (close(a.totalBytes, b.totalBytes, a.totalBytes) && close(a.usedBytes, b.usedBytes, a.totalBytes));

/** Which remembered disk each one is: by its own name, another of its names, or size and fill. */
function match(disks: Disk[], known: Map<string, Seen>): Map<Disk, string> {
  const found = new Map<Disk, string>();
  const rules: ((d: Disk, key: string, s: Seen) => boolean)[] = [
    (d, key) => key === `d:${d.name}`,
    (d, _key, s) => s.names.includes(d.name) && close(s.total, d.totalBytes, d.totalBytes),
    (d, _key, s) => close(s.total, d.totalBytes, d.totalBytes) && close(s.used, d.usedBytes, d.totalBytes),
  ];
  for (const rule of rules) {
    for (const d of disks) {
      if (found.has(d)) continue;
      const hit = [...known].find(([key, s]) => ![...found.values()].includes(key) && rule(d, key, s));
      if (hit) found.set(d, hit[0]);
    }
  }
  return found;
}

/** Those with `system` write, each with what stays hidden from them. */
async function systemWriters(configs: ServiceConfig[]) {
  const people = (await storedViewers()).filter((u) => atLeast(u.levels, "system", "write"));
  return Promise.all(people.map(async (u) => ({ id: u.id, hidden: hiddenServices(configs, await getServiceAccess(u)) })));
}

/** Worth a write? `used` drifts all the time: half of what still counts as the same disk is enough. */
const changed = (before: Seen, after: Seen) =>
  before.level !== after.level ||
  before.total !== after.total ||
  before.names.join("\n") !== after.names.join("\n") ||
  Math.abs(before.used - after.used) > after.total * 0.005;

/** Today's reading of each disk: the first one of the UTC day stays, whatever restarts. */
async function record(disks: { key: string; disk: Disk }[], signal: AbortSignal): Promise<void> {
  const now = Date.now();
  const day = utcDay(now);
  signal.throwIfAborted();
  const added = await db
    .insert(schema.diskHistory)
    .values(disks.map(({ key, disk }) => ({ disk: key, day, usedBytes: disk.usedBytes, totalBytes: disk.totalBytes })))
    .onConflictDoNothing()
    .returning({ disk: schema.diskHistory.disk });
  if (added.length > 0) await db.delete(schema.diskHistory).where(lt(schema.diskHistory.day, utcDay(now - (HISTORY_DAYS - 1) * 86_400_000)));
}

async function run(signal: AbortSignal): Promise<void> {
  const configs = (await getServiceConfigs()).filter((c) => c.active);
  const { sources, disks } = await readDisks(configs);
  if (disks.length === 0) return;

  const state = jobState("disks", signal);
  // A source heard for the first time: what it shows is the starting point, not news.
  const heard = (await state.get<string[]>("sources")) ?? [];
  const known = await state.entries<Seen>("d:");
  const matched = match(disks, known);
  // Read once, and only in a run that has something to say.
  let writers: ReturnType<typeof systemWriters> | undefined;

  const keyOf = (disk: Disk) => matched.get(disk) ?? `d:${disk.name}`;
  try {
    await record(disks.map((disk) => ({ key: keyOf(disk).slice(2), disk })), signal);
  } catch (e) {
    signal.throwIfAborted();
    console.warn(`[background] "disks": no history written: ${errorText(e)}`);
  }

  for (const disk of disks) {
    const key = keyOf(disk);
    const seen = matched.has(disk) ? known.get(key) : undefined;
    const reporting = sources.filter((s) => s.disks.some((d) => sameDisk(disk, d)));
    const names = [...new Set([...(seen?.names ?? []), disk.name, ...reporting.flatMap((s) => s.disks.filter((d) => sameDisk(disk, d)).map((d) => d.name))])];
    const level = diskLevel(seen?.level ?? 0, diskPct(disk));
    const after: Seen = { names, total: disk.totalBytes, used: disk.usedBytes, level };
    const starting = !seen && reporting.every((s) => !heard.includes(s.id));
    try {
      if (starting || level <= (seen?.level ?? 0)) {
        if (!seen || changed(seen, after)) await state.set(key, after);
        continue;
      }
      // A path that names a hidden service is not said to that person.
      const userIds = (await (writers ??= systemWriters(configs))).filter((w) => !w.hidden.mentions(disk.name)).map((w) => w.id);
      await state.once(key, after, () =>
        notify({
          userIds,
          kind: "system",
          title: `${disk.name} is ${diskPct(disk)}% full`,
          body: `${fmtBytes(disk.totalBytes - disk.usedBytes)} of ${fmtBytes(disk.totalBytes)} is free. Downloads and imports stop when the disk is full.`,
          url: "/system",
        }),
      );
    } catch (e) {
      signal.throwIfAborted();
      console.warn(`[background] "disks": not reported: ${errorText(e)}`);
    }
  }
  const all = [...new Set([...heard, ...sources.map((s) => s.id)])];
  if (all.length > heard.length) await state.set("sources", all);
}

export const disksJob: Job = { name: "disks", run };
