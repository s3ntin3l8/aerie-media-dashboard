// ============================================================
// AERIE — job `services`: a service is down, and works again (server-only)
// Same source and rules as the status page: Gatus, two failed checks in a
// row, quiet during planned maintenance. Unknown changes nothing.
// ============================================================
import "server-only";
import { errorText, type Job } from "@/lib/background/scheduler";
import { jobState } from "@/lib/background/state";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { storedViewers } from "@/lib/auth/storedViewer";
import { atLeast } from "@/lib/auth/sections";
import { currentAnnouncements } from "@/lib/data/announcements";
import { findHealth } from "@/lib/data/gatusMatch";
import { gatusChecks } from "@/lib/integrations/clients/gatus";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { notify } from "@/lib/notifications/send";
import { isDown } from "@/lib/systemProblems";

/** How long down before it is reported, and how long up before the recovery is. */
export const SETTLE_MS = 5 * 60_000;
/** A service that keeps going up and down is reported down at most this often. */
export const QUIET_MS = 60 * 60_000;

interface Seen {
  downSince?: number;
  upSince?: number;
  /** A "down" went out and no "works again" yet. */
  reported?: boolean;
  /** When the last "down" went out. */
  toldAt?: number;
  /** Already down at the first run: neither it nor its recovery is news. */
  muted?: boolean;
}

/** What to remember, and the message that goes with it, if any. */
function next(seen: Seen, down: boolean, now: number, quiet: boolean): { state: Seen; tell?: "down" | "up" } {
  if (!seen.reported) {
    if (!down) return { state: { toldAt: seen.toldAt } };
    const state = { ...seen, downSince: seen.downSince ?? now };
    const due = !seen.muted && now - state.downSince >= SETTLE_MS && (!seen.toldAt || now - seen.toldAt >= QUIET_MS);
    return due && !quiet ? { state: { ...state, reported: true, toldAt: now }, tell: "down" } : { state };
  }
  if (down) return { state: { ...seen, upSince: undefined } };
  const state = { ...seen, upSince: seen.upSince ?? now };
  return now - state.upSince >= SETTLE_MS && !quiet ? { state: { toldAt: seen.toldAt }, tell: "up" } : { state };
}

/** Those with `system` write, each with their service check. */
async function systemWriters() {
  const people = (await storedViewers()).filter((u) => atLeast(u.levels, "system", "write"));
  return Promise.all(people.map(async (u) => ({ id: u.id, sees: await getServiceAccess(u) })));
}

async function run(signal: AbortSignal): Promise<void> {
  const configs = (await getServiceConfigs()).filter((c) => c.active);
  if (!configs.some((c) => c.id === "gatus")) return;
  // Can't be reached: throws, and nothing changes.
  const checks = await gatusChecks();
  if (checks.length === 0) return;

  const state = jobState("services", signal);
  const first = (await state.get("init")) === undefined;
  const known = await state.entries<Seen>("s:");
  const quiet = (await currentAnnouncements()).maintenanceUntil !== null;
  const now = Date.now();
  // Read once, and only in a run that has something to say.
  let writers: ReturnType<typeof systemWriters> | undefined;

  for (const service of configs) {
    const beats = findHealth(checks, service)?.beats ?? [];
    const down = isDown(beats);
    // No result, or one failed check: not known either way.
    if (!down && beats.at(-1) !== 1) continue;
    const key = `s:${service.id}`;
    const seen = known.get(key) ?? {};
    if (first) {
      if (down) await state.set(key, { downSince: now, muted: true } satisfies Seen);
      continue;
    }
    const { state: after, tell } = next(seen, down, now, quiet);
    try {
      if (!tell) {
        if (JSON.stringify(after) !== JSON.stringify(seen)) await state.set(key, after);
        continue;
      }
      // Only those who may see this service: nobody else reads its name.
      const userIds = (await (writers ??= systemWriters())).filter((w) => w.sees(service)).map((w) => w.id);
      await state.once(key, after, () =>
        notify({
          userIds,
          kind: "system",
          title: tell === "down" ? `${service.name} isn’t responding` : `${service.name} works again`,
          body: tell === "down" ? "It has been down for 5 minutes or more." : "Its checks pass again.",
          url: "/system",
        }),
      );
    } catch (e) {
      signal.throwIfAborted();
      console.warn(`[background] "services": ${service.id} not reported: ${errorText(e)}`);
    }
  }
  // One that is gone or switched off is forgotten: no "works again" for it later.
  for (const key of known.keys()) if (!configs.some((c) => `s:${c.id}` === key)) await state.delete(key);
  if (first) await state.set("init", true);
}

export const servicesJob: Job = { name: "services", run };
