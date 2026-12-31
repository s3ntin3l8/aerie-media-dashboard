/**
 * What "Free up space" shows in the demo: sizes and dates for Radarr's and Sonarr's whole lists,
 * older approved requests, and when titles were last watched. Only the lists and reads that page
 * makes are touched, so title pages and the other screens stay as they are.
 */
const DAY = 86_400_000;
const GiB = 1024 ** 3;
const iso = (ms) => new Date(ms).toISOString();

/** Movie sizes in GiB, by TMDB id. */
// 9102, 9106 and 9108 are as large as their files (./optimize.mjs).
const MOVIES = { 9101: 62, 9102: 24.6, 9105: 48.6, 9106: 71, 9108: 62.3, 9111: 24 };
/** Series: GiB of each season with files. */
const SEASONS = { 9201: [92, 88, 41], 9202: [66], 9204: [96], 9205: [58, 52], 9206: [168], 9210: [68] };

/** Titles added long ago move this far back; shifting them all alike keeps the library's order. */
const OLD_FROM_DAYS = 40;
const OLD_SHIFT_DAYS = 450;

/** Days since the last play, by TMDB id; null was never played. Titles not named were played a month ago. */
const PLAYED = { 9102: null, 9105: null, 9106: 510, 9108: 400, 9111: 430, 9201: 1, 9204: 2, 9205: 0, 9210: null };

/** Days since a title was last played; null for never. */
export const playedDays = (tmdbId) => (Object.hasOwn(PLAYED, tmdbId) ? PLAYED[tmdbId] : 30);

/** The history Tautulli keeps starts this long ago. */
const HISTORY_DAYS = 900;

/** Approved requests older than the ones the Requests page shows. */
const REQUESTS = [
  { id: 20, tmdbId: 9205, userId: 3, status: 2, mediaStatus: 5, ageHours: 12_000, seasons: [1, 2] },
  { id: 19, tmdbId: 9105, userId: 3, status: 2, mediaStatus: 5, ageHours: 11_000 },
  { id: 18, tmdbId: 9204, userId: 5, status: 2, mediaStatus: 5, ageHours: 9_000, seasons: [1] },
  { id: 17, tmdbId: 9201, userId: 1, status: 2, mediaStatus: 5, ageHours: 8_000, seasons: [1, 2] },
  { id: 16, tmdbId: 9111, userId: 2, status: 2, mediaStatus: 5, ageHours: 13_000 },
];

export const spaceRequests = () => REQUESTS;

function sized(record, now) {
  const age = (now - Date.parse(record.added)) / DAY;
  const added = age > OLD_FROM_DAYS ? iso(now - (age + OLD_SHIFT_DAYS) * DAY) : record.added;
  if (record.seasons === undefined) {
    const gib = MOVIES[record.tmdbId];
    if (!gib || !record.hasFile) return { ...record, added };
    const file = added === record.added ? record.movieFile : { ...record.movieFile, dateAdded: added };
    return { ...record, added, sizeOnDisk: Math.round(gib * GiB), movieFile: file };
  }
  const sizes = SEASONS[record.tmdbId];
  if (!sizes || !record.statistics.sizeOnDisk) return { ...record, added };
  // Little Orbit's second season is only here, not on its title page.
  const rows = sizes.length > record.seasons.length ? sizes.map((_, i) => record.seasons[i] ?? { ...record.seasons[0], seasonNumber: i + 1 }) : record.seasons;
  const seasons = rows.map((s, i) => ({ ...s, statistics: { ...s.statistics, sizeOnDisk: Math.round((sizes[i] ?? 0) * GiB) } }));
  const sizeOnDisk = seasons.reduce((n, s) => n + s.statistics.sizeOnDisk, 0);
  return { ...record, added, seasons, statistics: { ...record.statistics, sizeOnDisk } };
}

/** Radarr's and Sonarr's whole lists; any other answer as it is. */
export function spaceSizes(svc, path, q, answer, now) {
  const whole =
    (svc === "radarr" && path === "api/v3/movie" && !q.has("tmdbId")) || (svc === "sonarr" && path === "api/v3/series" && !q.has("tvdbId"));
  return whole && Array.isArray(answer) ? answer.map((r) => sized(r, now)) : answer;
}

/** `answer` is what ./surprise.mjs says to the same command. */
export function spaceTautulli(cmd, q, now, answer) {
  if (cmd === "get_history" && q.get("order_dir") === "asc") {
    const date = Math.floor((now - HISTORY_DAYS * DAY) / 1000);
    return { recordsFiltered: 1, recordsTotal: 1, data: [{ date, started: date }] };
  }
  if (cmd !== "get_library_media_info" || !answer) return answer;
  const data = answer.data.map((row) => {
    const days = playedDays(row.rating_key);
    return { ...row, last_played: days === null ? null : Math.floor((now - days * DAY) / 1000) };
  });
  return { ...answer, data };
}
