// ============================================================
// AERIE — read what the simple status needs (server-only)
// Its own small read, not the snapshot: monitoring, disk space and
// processor load. Every read degrades to "not known".
// ============================================================
import "server-only";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { findHealth } from "@/lib/data/gatusMatch";
import { answerQuestions } from "@/lib/data/simpleStatusAnswers";
import { safe } from "@/lib/data/snapshot";
import { arrDiskSpace, beszelMetrics, gatusHealth, prometheusMetrics } from "@/lib/integrations/clients";
import { configMatchesLogo, getAllServiceSecrets, getDeploymentSetting, getServiceConfigs } from "@/lib/integrations/registry";
import { cantCheck, type SimpleStatus } from "@/lib/simpleStatus";
import { atLeast } from "@/lib/auth/sections";
import type { AppUser } from "@/lib/types";

const FETCHERS = ["radarr", "sonarr", "nzbget", "qbittorrent", "sabnzbd", "transmission", "deluge"];
const DISK_LOW = 0.05;
const BUSY_PCT = 90;
/** Samples are a minute apart. */
const BUSY_SAMPLES = 5;

/** Who the answers are for. `friend` is what an admin gets to see how a friend sees it. */
export type StatusViewer = Pick<AppUser, "role" | "groups" | "levels">;
export const FRIEND_VIEWER = { role: "user", groups: ["friends"] } as const;

/** A history of only zeros is a failed query, not an idle processor. */
export function isBusy(cpuHistory: number[] | undefined): boolean | null {
  if (!cpuHistory || cpuHistory.every((v) => v === 0)) return null;
  const recent = cpuHistory.slice(-BUSY_SAMPLES);
  return recent.length === BUSY_SAMPLES && recent.every((v) => v > BUSY_PCT);
}

async function read(viewer: Pick<AppUser, "role" | "groups">) {
  const [configs, secrets, sees, metricsSetting] = await Promise.all([
    getServiceConfigs(),
    getAllServiceSecrets("apiKey"),
    getServiceAccess({ role: viewer.role, groups: [...viewer.groups] }),
    getDeploymentSetting("metricsSource"),
  ]);
  const active = configs.filter((c) => c.active);
  const on = (id: string) => active.some((c) => c.id === id);
  const has = (id: string) => on(id) && secrets.has(id);
  // As the snapshot picks it: Beszel when chosen or alone, Prometheus otherwise.
  const metrics =
    metricsSetting === "beszel" && has("beszel") ? beszelMetrics
    : on("prometheus") ? prometheusMetrics
    : has("beszel") ? beszelMetrics
    : null;

  const [health, disks, host] = await Promise.all([
    on("gatus") ? safe(gatusHealth) : null,
    Promise.all((["sonarr", "radarr"] as const).map((id) => (has(id) ? safe(() => arrDiskSpace(id)) : null))),
    metrics ? safe(metrics) : null,
  ]);

  const services = active.map((c) => {
    const found = health ? findHealth(health, c) : undefined;
    return {
      id: c.id,
      name: c.name,
      cat: c.cat,
      fetches: FETCHERS.some((logo) => configMatchesLogo(c, logo)),
      visible: sees(c),
      checks: found && found.status !== "unknown" ? found.beats : [],
    };
  });
  const diskLow = disks.flatMap((d) => d ?? []).some((m) => m.totalBytes > 0 && m.freeBytes / m.totalBytes < DISK_LOW);
  return { services, diskLow, busy: isBusy(host?.cpuHistory) };
}

export async function getSimpleStatus(viewer: StatusViewer): Promise<SimpleStatus> {
  const checkedAt = new Date().toISOString();
  try {
    const { problems, ...status } = answerQuestions({ ...(await read(viewer)), checkedAt });
    return atLeast(viewer.levels, "system", "write") ? { ...status, problems } : status;
  } catch (e) {
    console.warn(`[status] not readable: ${e instanceof Error ? e.message : String(e)}`);
    return cantCheck(checkedAt);
  }
}

/** The answers for `user`, or, for an admin asking how friends see it, a friend's. */
export async function statusFor(user: AppUser, asFriend: boolean): Promise<SimpleStatus> {
  if (!asFriend || user.role !== "admin") return getSimpleStatus(user);
  // A friend's levels never include `system` write, so no problem count goes along.
  return getSimpleStatus({ ...FRIEND_VIEWER, groups: [...FRIEND_VIEWER.groups], levels: { ...user.levels, system: "read" } });
}
