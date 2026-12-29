/**
 * What "Surprise me" reads from Tautulli: the movies and series in the library, one title's details, the
 * server's id and one person's plays. The demo admin watched one movie lately, and exactly one other shares
 * a genre with it, so the suggestion is the same on every run.
 */
import { CATALOG, ADMIN, NOT_HERE, titleById } from "./catalog.mjs";

const DAY = 86_400_000;

/** Upcoming or still downloading: not in the library. */
const NOT_IN_LIBRARY = [...NOT_HERE, 9104, 9107, 9110];

/** section_id → the catalogue's kind, as `get_libraries` numbers them. */
const SECTIONS = { 1: "movie", 2: "tv" };

/** Movies each person finished, by Tautulli user id. */
const WATCHED = { [ADMIN.id]: [9106] };

/** The answer to `cmd`, or undefined for what ./upstream.mjs answers itself. */
export function surpriseTautulli(cmd, q, now) {
  if (cmd === "get_server_info") return { pms_identifier: "demo-server" };
  if (cmd === "get_library_media_info") {
    const rows = CATALOG.filter((t) => t.type === SECTIONS[q.get("section_id")] && !NOT_IN_LIBRARY.includes(t.tmdbId))
      .map((t) => ({ rating_key: String(t.tmdbId), title: t.title, year: String(t.year), media_type: t.type === "tv" ? "show" : "movie" }));
    const start = Number(q.get("start") ?? 0);
    return { recordsFiltered: rows.length, recordsTotal: rows.length, data: rows.slice(start, start + Number(q.get("length") ?? 25)) };
  }
  if (cmd === "get_metadata") {
    const t = titleById(q.get("rating_key"));
    if (!t) return undefined;
    return {
      rating_key: String(t.tmdbId),
      title: t.title,
      year: String(t.year),
      summary: t.overview,
      duration: String(t.runtime * 60_000),
      genres: t.genres,
      thumb: `/library/metadata/${t.tmdbId}/thumb/1`,
      art: `/library/metadata/${t.tmdbId}/art/1`,
      guids: [`tmdb://${t.tmdbId}`],
    };
  }
  // Only a read of one person's plays; the dashboard's history is everybody's.
  if (cmd === "get_history" && q.get("user_id")) {
    const ids = q.get("media_type") === "movie" ? (WATCHED[q.get("user_id")] ?? []) : [];
    const data = ids.map((id, i) => ({ rating_key: id, media_type: "movie", watched_status: 1, date: Math.floor((now - (i + 2) * DAY) / 1000) }));
    return { recordsFiltered: data.length, recordsTotal: data.length, data };
  }
  return undefined;
}
