/**
 * What "Carry on watching" reads from Tautulli: the demo admin stopped three titles halfway, none of them
 * the one they are playing. A movie's and a series' own details are answered by ./surprise.mjs.
 */
import { ADMIN, titleById } from "./catalog.mjs";

const HOUR = 3_600_000;
const episodeKey = (tmdbId, episode) => tmdbId * 100 + episode;

/** Newest first. With each title's length in the catalogue these leave 20, 68 and 38 minutes. */
const STOPPED = [
  { tmdbId: 9204, season: 2, episode: 5, percent: 64, hoursAgo: 14 },
  { tmdbId: 9101, percent: 42, hoursAgo: 38 },
  { tmdbId: 9202, season: 1, episode: 4, percent: 21, hoursAgo: 90 },
];

function row(s, now) {
  const t = titleById(s.tmdbId);
  const tv = t.type === "tv";
  return {
    user_id: ADMIN.id,
    media_type: tv ? "episode" : "movie",
    rating_key: tv ? episodeKey(s.tmdbId, s.episode) : s.tmdbId,
    grandparent_rating_key: tv ? s.tmdbId : "",
    title: tv ? `Episode ${s.episode}` : t.title,
    grandparent_title: tv ? t.title : "",
    year: t.year,
    media_index: s.episode ?? "",
    parent_media_index: s.season ?? "",
    percent_complete: s.percent,
    watched_status: 0,
    date: Math.floor((now - s.hoursAgo * HOUR) / 1000),
  };
}

/** The answer to `cmd`, or undefined for what this file doesn't know. */
export function carryOnTautulli(cmd, q, now) {
  // Only this read asks for single plays of one person.
  if (cmd === "get_history" && q.get("user_id") && q.get("grouping") === "0") {
    const rows = Number(q.get("user_id")) === ADMIN.id ? STOPPED.map((s) => row(s, now)) : [];
    const data = rows.filter((r) => r.media_type === q.get("media_type"));
    return { recordsFiltered: data.length, recordsTotal: data.length, data };
  }
  if (cmd === "get_metadata") {
    const s = STOPPED.find((x) => x.episode && episodeKey(x.tmdbId, x.episode) === Number(q.get("rating_key")));
    if (!s) return undefined;
    return { rating_key: q.get("rating_key"), title: `Episode ${s.episode}`, duration: String(titleById(s.tmdbId).runtime * 60_000) };
  }
  return undefined;
}
