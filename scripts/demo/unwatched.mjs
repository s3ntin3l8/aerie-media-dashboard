/**
 * What "Not watched for long" needs on top of ./space.mjs: a few movies that have been here for long
 * enough, who Tautulli keeps history for, and the plays of the last year. Only commands and reads that
 * tab makes are answered, so the other screens stay as they are.
 *
 * The demo has no series to suggest: every one of them is playing or in the download queue.
 */
import { ACCOUNTS, CATALOG } from "./catalog.mjs";
import { playedDays } from "./space.mjs";

const DAY = 86_400_000;
const iso = (ms) => new Date(ms).toISOString();

/** Days ago these movies arrived, by TMDB id. Elsewhere in the demo they are new. */
const HERE_SINCE = { 9102: 640, 9106: 700, 9108: 530 };

/** Radarr's list as only this tab asks for it, with the older dates. */
export function unwatchedMovies(svc, path, q, answer, now) {
  if (svc !== "radarr" || path !== "api/v3/movie" || !q.has("excludeLocalCovers") || !Array.isArray(answer)) return answer;
  return answer.map((r) => {
    const days = HERE_SINCE[r.tmdbId];
    if (!days || !r.movieFile) return r;
    const at = iso(now - days * DAY);
    return { ...r, added: at, movieFile: { ...r.movieFile, dateAdded: at } };
  });
}

/** The answer to `cmd`, or undefined for what others answer. */
export function unwatchedTautulli(cmd, q, now) {
  if (cmd === "get_libraries_table") {
    return { data: [1, 2, 3].map((section_id) => ({ section_id, keep_history: 1 })) };
  }
  // The dashboard's history reads ask for no sort of title.
  if (cmd === "get_history" && q.get("media_type") && q.get("include_archived")) {
    const movie = q.get("media_type") === "movie";
    const rows = CATALOG.filter((t) => t.type === (movie ? "movie" : "tv")).flatMap((t) => {
      const days = playedDays(t.tmdbId);
      if (days === null) return [];
      const date = Math.floor((now - days * DAY) / 1000);
      return [{ title: movie ? t.title : "An episode", grandparent_title: movie ? "" : t.title, year: t.year, date, started: date }];
    });
    const start = Number(q.get("start") ?? 0);
    return { recordsFiltered: rows.length, data: rows.slice(start, start + Number(q.get("length") ?? 25)) };
  }
  return undefined;
}

/** `get_users` also says whose plays are kept (everyone's) and which libraries are shared with them (all). */
export const unwatchedUsers = () => ACCOUNTS.map((u) => ({ user_id: u.id, is_active: 1, keep_history: 1, shared_libraries: ["1", "2", "3"] }));
