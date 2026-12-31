// ============================================================
// AERIE — when a title was last watched (client-safe, pure)
// "Unknown" is its own answer: a missing or incomplete history must
// never make a title look unwatched.
// ============================================================

/** Why there is no history: none to read, a streaming service without one, a person whose plays aren't kept, or a failed read. */
export type NoHistory = "none" | "other-server" | "untracked" | "unreadable";

export type HistoryState = { known: true; since: string } | { known: false; why: NoHistory };

/** `at` is null when the history is certain it was never played. */
export type LastPlayed = { known: true; at: string | null } | { known: false };

/**
 * The latest of: last played by anyone, added, start of the history. Null when that can't be told,
 * so a title that is new, or older than the history, is never counted as old.
 */
export function quietSince(last: LastPlayed, added: string | undefined, history: HistoryState): number | null {
  if (!history.known || !last.known) return null;
  const times = [last.at, added, history.since].map((v) => (v ? Date.parse(v) : NaN));
  // Without the date it was added, or the start of the history, it might be new.
  if (Number.isNaN(times[1]) || Number.isNaN(times[2])) return null;
  return Math.max(...times.filter((t) => !Number.isNaN(t)));
}

export const QUIET_MONTHS = 12;

export function notWatchedForAYear(last: LastPlayed, added: string | undefined, history: HistoryState, now: number): boolean {
  const since = quietSince(last, added, history);
  if (since === null) return false;
  const limit = new Date(now);
  limit.setUTCMonth(limit.getUTCMonth() - QUIET_MONTHS);
  return since < limit.getTime();
}
