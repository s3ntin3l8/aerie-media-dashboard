// ============================================================
// AERIE — job `leaving`: titles marked as leaving soon (server-only)
// (1) A title that has been played since it was marked comes off
// the list; looked at no more often than the history is cached.
// (2) Who asked for a marked title is told, at most once a day.
// Nothing is ever removed from the library here.
// ============================================================
import "server-only";
import { readPeople } from "@/lib/background/requestNews/people";
import { errorText, type Job } from "@/lib/background/scheduler";
import { jobState } from "@/lib/background/state";
import { atLeast } from "@/lib/auth/sections";
import { ensureDb } from "@/lib/db/bootstrap";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { readList, externalId } from "@/lib/media/arrTitles";
import { keptKey } from "@/lib/media/keptTitles";
import { markedRows, readLeaving, recordsOf, takeMarking } from "@/lib/media/leaving";
import { couldLeaveText, dayText } from "@/lib/media/leavingTypes";
import { forTitle, readRequests } from "@/lib/media/unwatched";
import { HISTORY_TTL_MS, readWatchHistory } from "@/lib/media/watchHistory";
import { notify } from "@/lib/notifications/send";

const DAY = 86_400_000;
/** Titles marked in one go are told together. */
export const SETTLE_MS = 5 * 60_000;
/** How often who asked is looked up again. */
export const TELL_EVERY_MS = 10 * 60_000;

type State = ReturnType<typeof jobState>;

/** Take off what was played after it was marked. An unreadable history changes nothing. */
export async function takeOffWatched(state: State, signal: AbortSignal, now: number = Date.now()): Promise<void> {
  const rows = await markedRows();
  if (!rows.length || now - ((await state.get<number>("watched")) ?? 0) < HISTORY_TTL_MS) return;
  await state.set("watched", now);
  const { found } = await recordsOf(rows);
  if (!found.size) return;
  // Every title of these kinds: two of one name and year can't be told apart.
  const library = (
    await Promise.all(
      [...new Set(rows.map((r) => r.kind))].map(async (kind) =>
        (await readList(kind)).filter((r) => externalId(kind, r)).map((r) => ({ kind, title: r.title ?? "", year: r.year })),
      ),
    )
  ).flat();
  const history = await readWatchHistory(library, { now });
  if (!history.state.known) return;
  for (const row of rows) {
    const record = found.get(keptKey(row.kind, row.externalId));
    if (!record) continue;
    const last = history.lastPlayed({ kind: row.kind, title: record.title ?? "", year: record.year });
    if (!last.known || !last.at || Date.parse(last.at) <= row.markedAt.getTime()) continue;
    signal.throwIfAborted();
    await takeMarking(row);
  }
}

interface Told {
  at: number;
  /** The markings this person has heard of. */
  keys: string[];
}

export async function tellRequesters(state: State, signal: AbortSignal, now: number = Date.now()): Promise<void> {
  const rows = (await markedRows()).filter((r) => r.until.getTime() > now);
  if (!rows.length || rows.some((r) => now - r.markedAt.getTime() < SETTLE_MS)) return;
  if (now - ((await state.get<number>("tell")) ?? 0) < TELL_EVERY_MS) return;

  const configs = await getServiceConfigs();
  // Without a request system nobody asked. Unreadable: throws, and the next run tries again.
  const requests = (await readRequests(configs)).filter((r) => r.status === 2 || r.status === 5);
  if (!requests.length) return void (await state.set("tell", now));
  const [items, people] = await Promise.all([readLeaving(now), readPeople()]);

  const due = new Map<string, typeof items>();
  for (const item of items) {
    const askers = requests
      .filter((r) => forTitle(item.kind, r, { tmdbId: item.tmdbId, tvdbId: item.externalId }))
      .flatMap((r) => people.of(r.requestedBy?.id)?.id ?? []);
    for (const id of new Set(askers)) {
      const user = people.byId.get(id)!;
      // Not who marked it, and only who may see the title.
      if (id === item.markedBy || !atLeast(user.levels, "library", "read")) continue;
      due.set(id, [...(due.get(id) ?? []), item]);
    }
  }

  const keyOf = (i: (typeof items)[number]) => `${keptKey(i.kind, i.externalId)}@${i.markedAt.getTime()}`;
  const listed = new Set(items.map(keyOf));
  for (const [userId, own] of due) {
    signal.throwIfAborted();
    const told = await state.get<Told>(`told:${userId}`);
    const news = own.filter((i) => !told?.keys.includes(keyOf(i)));
    // Once a day. A title stays 14 days, so what is left over is told with the next one.
    if (!news.length || (told && now - told.at < DAY)) continue;
    const [first] = news;
    const body =
      news.length === 1
        ? `${first.title}: ${couldLeaveText(first.until).toLowerCase()}.`
        : `${first.title} and ${news.length - 1} more you asked for are leaving soon, the first after ${dayText(first.until)}.`;
    const value: Told = { at: now, keys: [...(told?.keys.filter((k) => listed.has(k)) ?? []), ...news.map(keyOf)] };
    await state.once(`told:${userId}`, value, () => notify({ userIds: [userId], kind: "requests", title: "Leaving soon", body, url: "/requests?view=yours" }));
  }
  await state.set("tell", now);
}

async function run(signal: AbortSignal): Promise<void> {
  await ensureDb();
  const state = jobState("leaving", signal);
  const failed: unknown[] = [];
  for (const part of [takeOffWatched, tellRequesters]) {
    signal.throwIfAborted();
    try {
      await part(state, signal);
    } catch (e) {
      console.warn(`[background] "leaving": ${errorText(e)}`);
      failed.push(e);
    }
  }
  if (failed.length > 0) throw failed[0];
}

export const leavingJob: Job = { name: "leaving", run };
