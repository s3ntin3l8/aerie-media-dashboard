// ============================================================
// AERIE — follows that end by themselves (server-only)
// When the person may no longer read the library, or the series has
// left it. Each only after it was seen twice, and never because
// something couldn't be read.
// ============================================================
import "server-only";
import { errorText } from "@/lib/background/scheduler";
import type { jobState } from "@/lib/background/state";
import { atLeast } from "@/lib/auth/sections";
import { storedViewers } from "@/lib/auth/storedViewer";
import { db, schema } from "@/lib/db/client";
import { librarySeries, serviceOn } from "@/lib/follows/library";
import { allFollows, removeFollowsOfSeries, removeFollowsOfUser, type Follow } from "@/lib/follows/store";

/** How often the library is compared. */
export const LIBRARY_CHECK_MS = 10 * 60_000;
export const SEEN_TO_END = 2;

type State = ReturnType<typeof jobState>;

/** Counts the runs that saw `key` as over; true when that is often enough. */
async function seen(state: State, key: string, known: Map<string, number>): Promise<boolean> {
  const count = (known.get(key) ?? 0) + 1;
  if (count < SEEN_TO_END) {
    await state.set(key, count);
    return false;
  }
  await state.delete(key);
  return true;
}

async function lostAccess(state: State, follows: Follow[]): Promise<void> {
  const viewers = new Map((await storedViewers()).map((u) => [u.id, u]));
  const rows = await db.select({ id: schema.users.id, role: schema.users.role, groups: schema.users.groups }).from(schema.users);
  // Unknown groups are "not seen yet", not "may not".
  const unseen = new Set(rows.filter((r) => r.role !== "admin" && r.groups == null).map((r) => r.id));
  const known = await state.entries<number>("lost:");
  const followers = new Set(follows.map((f) => f.userId));
  for (const userId of followers) {
    const user = viewers.get(userId);
    const key = `lost:${userId}`;
    if (user && !unseen.has(userId) && !atLeast(user.levels, "library", "read")) {
      if (await seen(state, key, known)) await removeFollowsOfUser(userId);
    } else if (known.has(key)) await state.delete(key);
  }
  for (const key of known.keys()) if (!followers.has(key.slice(5))) await state.delete(key);
}

async function leftLibrary(state: State, follows: Follow[], now: number): Promise<void> {
  const last = await state.get<number>("library-checked");
  if (last !== undefined && now - last < LIBRARY_CHECK_MS) return;
  if (!(await serviceOn("sonarr"))) return;
  const held = new Set((await librarySeries()).map((s) => s.tvdbId));
  // An empty library says more about the answer than about the library.
  if (held.size === 0) return;
  await state.set("library-checked", now);
  const known = await state.entries<number>("gone:");
  const followed = new Set(follows.map((f) => f.tvdbId));
  for (const tvdbId of followed) {
    const key = `gone:${tvdbId}`;
    if (!held.has(tvdbId)) {
      if (await seen(state, key, known)) await removeFollowsOfSeries(tvdbId);
    } else if (known.has(key)) await state.delete(key);
  }
  for (const key of known.keys()) if (!followed.has(Number(key.slice(5)))) await state.delete(key);
}

/** Never stops the job it runs in. */
export async function pruneFollows(state: State, signal: AbortSignal): Promise<void> {
  try {
    const follows = await allFollows();
    if (follows.length === 0) {
      // A count left over would end a later follow a check too early.
      for (const prefix of ["lost:", "gone:"]) for (const key of (await state.entries(prefix)).keys()) await state.delete(key);
      return;
    }
    for (const step of [() => lostAccess(state, follows), () => leftLibrary(state, follows, Date.now())]) {
      try {
        await step();
      } catch (e) {
        signal.throwIfAborted();
        console.warn(`[background] "requests": follows not checked: ${errorText(e)}`);
      }
    }
  } catch (e) {
    signal.throwIfAborted();
    console.warn(`[background] "requests": follows not read: ${errorText(e)}`);
  }
}
