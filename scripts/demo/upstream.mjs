/**
 * The demo's fake upstream: one loopback HTTP server that stands in for every
 * service Aerie polls (Tautulli, Overseerr, Sonarr, Radarr, NZBGet, Gatus,
 * Prometheus, plus the artwork they serve). Aerie has no mock fallback, so
 * without this every panel would be an empty state.
 *
 * Each service lives under its own path prefix (`/tautulli/...`), matching the
 * `internalUrl`s in ./config.mjs. Titles and people come only from ./catalog.mjs.
 * Anything that moves (stream progress, bandwidth, download queues, graphs) is a
 * pure function of the clock, never of a request counter, so the dashboard's 3s
 * polling shows steady motion however often it asks. Response shapes follow what
 * lib/integrations/clients/* parses; tests/unit/demo-upstream.test.ts runs those
 * real clients against this server to catch drift.
 */
import http from "node:http";
import { CATALOG, LIBRARIES, REQUESTS, USERS, ADMIN, FRIEND, ACCOUNTS, RECENTLY_ADDED, PARTIAL, NOT_HERE, WATCHLISTS, ALSO_FOUND, titleById, tvdbIdOf, userById } from "./catalog.mjs";
import { createRequesting } from "./requesting.mjs";
import { createBazarr } from "./bazarr.mjs";
import { createLibrary } from "./library.mjs";
import { createMonitoring } from "./monitoring.mjs";
import { radarrHealth } from "./dismissed.mjs";
import { createHeld } from "./held.mjs";
import { createReleases } from "./releases.mjs";
import { createReplace } from "./replace.mjs";
import { withOptimizeFiles } from "./optimize.mjs";
import { BAD_QUERY, createIssues, mediaIdOf } from "./issues.mjs";
import { GATUS_NAMES, SERVICES } from "./config.mjs";
import { HALTED_QUEUE, createQueueControl } from "./queue.mjs";
import { createNzbget } from "./nzbget.mjs";
import { traefikSnapshot } from "./traefik.mjs";
import { plex } from "./plex.mjs";
import { createImports } from "./imports.mjs";
import { avatarForUser, posterForRef } from "./posters.mjs";
import { surpriseTautulli } from "./surprise.mjs";
import { leavingRequests } from "./leaving.mjs";
import { LONG_AGO } from "./history.mjs";
import { spaceRequests, spaceSizes, spaceTautulli } from "./space.mjs";
import { unwatchedMovies, unwatchedTautulli, unwatchedUsers } from "./unwatched.mjs";

const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const GiB = 1024 ** 3;
const TiB = 1024 ** 4;

/** Small seeded PRNG (mulberry32), so generated lists are the same on every run. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth 0..1 wobble of time `t` (seconds), different per `seed`. */
const wobble = (t, seed) =>
  0.5 + 0.5 * (0.6 * Math.sin(t / (11 + (seed % 7)) + seed) + 0.4 * Math.sin(t / (3.1 + (seed % 3)) + seed * 2));

const iso = (ms) => new Date(ms).toISOString();
const pad = (n) => String(n).padStart(2, "0");
const hms = (sec) => `${pad(Math.floor(sec / 3600))}:${pad(Math.floor((sec % 3600) / 60))}:${pad(Math.floor(sec % 60))}`;

/** Overseerr media status for a title: its request's, else "available" (it is in the library). */
function mediaStatusOf(tmdbId) {
  if (tmdbId === PARTIAL.tmdbId) return 4;
  if (NOT_HERE.includes(tmdbId)) return 1;
  const r = REQUESTS.find((x) => x.tmdbId === tmdbId);
  return r ? r.mediaStatus : 5;
}

/** One title's records in Radarr, Sonarr and Overseerr. */
const library = createLibrary(mediaStatusOf);

const EPISODE_NAMES = ["The Tide Table", "Low Water", "A Quiet Signal", "Winter Rules", "Paper Boats", "The Long Way Round", "Lamp Oil", "Second Shift"];

// ── Tautulli ────────────────────────────────────────────────────────────────

/**
 * The four live Plex sessions: the demo admin, two members away from home and the preview's friend.
 * `kbps` wobbles over time; `startPct` is where playback began.
 */
const STREAMS = [
  { key: "101", tmdbId: 9201, userId: ADMIN.id, startPct: 54, kbps: 22000, res: "4k", range: "Dolby Vision", codec: "hevc", decision: "direct play", player: "Living Room TV", platform: "Android", product: "Plex for Android (TV)", local: true, state: "playing", season: 2, episode: 5 },
  // Converted from 4K to 1080p, held under an 8 Mbps limit.
  { key: "102", tmdbId: 9206, userId: 3, startPct: 31, kbps: 7600, sourceKbps: 58000, quality: "8 Mbps 1080p", res: "4k", range: "HDR10", sent: { res: "1080p", range: "SDR", container: "mpegts", audio: "aac", channels: "2" }, sound: "truehd", soundChannels: "8", soundLayout: "7.1", subtitle: { codec: "pgs", decision: "burn" }, ip: "203.0.113.24", codec: "hevc", decision: "transcode", player: "iPad", platform: "iOS", product: "Plex for iOS", local: false, state: "playing", season: 1, episode: 7 },
  { key: "103", tmdbId: 9202, userId: 2, startPct: 12, kbps: 18000, res: "4k", range: "HDR10", codec: "hevc", decision: "direct play", subtitle: { codec: "srt", language: "English", decision: "copy" }, ip: "198.51.100.7", player: "Apple TV", platform: "tvOS", product: "Plex for Apple TV", local: false, state: "playing", season: 1, episode: 3 },
  { key: "104", tmdbId: 9101, userId: FRIEND.id, startPct: 73, kbps: 12400, res: "1080p", range: "SDR", codec: "h264", decision: "direct play", player: "Chrome", platform: "Chrome", product: "Plex Web", local: true, state: "paused" },
];

const thumbOf = (tmdbId) => `/library/metadata/${tmdbId}/thumb/1`;
const artOf = (tmdbId) => `/library/metadata/${tmdbId}/art/1`;

function tautulliSession(s, t, elapsedSec) {
  const title = titleById(s.tmdbId);
  const isTv = title.type === "tv";
  const durationMs = title.runtime * MIN;
  const progress = s.state === "paused" ? s.startPct : (s.startPct + (elapsedSec * 1000 * 100) / durationMs) % 100;
  const bandwidth = s.state === "paused" ? 0 : Math.round(s.kbps * (0.92 + 0.16 * wobble(t / 1000, Number(s.key))));
  const user = userById(s.userId);
  const episodeTitle = EPISODE_NAMES[(s.tmdbId + s.key.length) % EPISODE_NAMES.length];
  return {
    session_key: s.key,
    session_id: `demo-${s.key}`,
    full_title: isTv ? `${title.title} - ${episodeTitle}` : title.title,
    title: isTv ? episodeTitle : title.title,
    media_type: isTv ? "episode" : "movie",
    year: String(title.year),
    rating_key: String(title.tmdbId * 10 + 1),
    grandparent_rating_key: String(title.tmdbId),
    guids: [`tmdb://${title.tmdbId}`],
    parent_title: isTv ? `Season ${s.season}` : "",
    grandparent_title: isTv ? title.title : "",
    user: user.name,
    user_id: user.id,
    user_thumb: `/users/${user.id}/avatar`,
    player: s.player,
    platform: s.platform,
    platform_version: "17.4",
    product: s.product,
    product_version: "9.31",
    device: s.platform,
    quality_profile: s.quality ?? "Original",
    video_full_resolution: s.res,
    video_codec: s.codec,
    stream_video_codec: s.sent ? "h264" : s.codec,
    stream_video_full_resolution: s.sent?.res ?? s.res,
    stream_video_dynamic_range: s.sent?.range ?? s.range,
    transcode_decision: s.decision,
    video_decision: s.decision === "transcode" ? "transcode" : "direct play",
    audio_decision: s.sent ? "transcode" : "direct play",
    subtitle_decision: s.subtitle?.decision ?? "",
    stream_bitrate: String(bandwidth),
    bitrate: String(s.sourceKbps ?? s.kbps),
    bandwidth: String(bandwidth),
    progress_percent: progress.toFixed(1),
    duration: String(durationMs),
    state: s.state,
    thumb: isTv ? "" : thumbOf(title.tmdbId),
    grandparent_thumb: isTv ? thumbOf(title.tmdbId) : "",
    art: isTv ? "" : artOf(title.tmdbId),
    grandparent_art: isTv ? artOf(title.tmdbId) : "",
    summary: title.overview,
    media_index: s.episode ?? "",
    parent_media_index: s.season ?? "",
    originally_available_at: `${title.year}-03-14`,
    content_rating: isTv ? "TV-14" : "PG-13",
    genres: title.genres,
    container: "mkv",
    stream_container: s.sent?.container ?? "mkv",
    audio_codec: s.sound ?? "eac3",
    stream_audio_codec: s.sent?.audio ?? "eac3",
    audio_channels: s.soundChannels ?? "6",
    stream_audio_channels: s.sent?.channels ?? "6",
    audio_channel_layout: s.soundLayout ?? "5.1(side)",
    video_dynamic_range: s.range,
    video_framerate: "24p",
    location: s.local ? "lan" : "wan",
    ip_address_public: s.ip ?? "",
    secure: "1",
    relayed: "0",
    local: s.local ? "1" : "0",
    transcode_hw_decoding: s.decision === "transcode" ? "1" : "0",
    transcode_hw_encoding: s.decision === "transcode" ? "1" : "0",
    transcode_throttled: "0",
    transcode_speed: s.decision === "transcode" ? "3.2" : "",
    transcode_progress: s.decision === "transcode" ? String(Math.min(100, Math.round(progress + 4))) : "",
    subtitles: s.subtitle ? "1" : "0",
    subtitle_codec: s.subtitle?.codec ?? "",
    subtitle_language: s.subtitle?.language ?? "",
  };
}

/** Evening-weighted play history (newest first), `hoursAgo` fixed per record so it is stable. */
const HISTORY = (() => {
  const rand = rng(77);
  const rows = [];
  for (let i = 0; i < 150; i++) {
    // 40 plays in the last 24h, the rest spread over the week; evenings are busier.
    const recent = i < 40;
    const hoursAgo = recent ? rand() * 23 : 24 + rand() * 144;
    const title = CATALOG[Math.floor(rand() * CATALOG.length)];
    const user = USERS[Math.floor(rand() * USERS.length)];
    rows.push({ hoursAgo, title, user, ep: 1 + Math.floor(rand() * 8), season: 1 + Math.floor(rand() * 2), minutes: 20 + Math.floor(rand() * 80), transcode: rand() < 0.25 });
  }
  return rows.sort((a, b) => a.hoursAgo - b.hoursAgo);
})();

function tautulliHistory(now, afterMs, length) {
  const records = HISTORY.filter((h) => now - h.hoursAgo * HOUR >= afterMs)
    .slice(0, length)
    .map((h, i) => {
      const isTv = h.title.type === "tv";
      const started = Math.floor((now - h.hoursAgo * HOUR) / 1000);
      return {
        row_id: 5000 - i,
        title: isTv ? EPISODE_NAMES[h.ep % EPISODE_NAMES.length] : h.title.title,
        parent_title: isTv ? `Season ${h.season}` : "",
        grandparent_title: isTv ? h.title.title : "",
        media_type: isTv ? "episode" : "movie",
        year: h.title.year,
        rating_key: h.title.tmdbId * 10 + 1,
        thumb: thumbOf(h.title.tmdbId),
        grandparent_thumb: isTv ? thumbOf(h.title.tmdbId) : "",
        friendly_name: h.user.name,
        user_id: h.user.id,
        started,
        stopped: started + h.minutes * 60,
        date: started,
        duration: h.minutes * 60,
        paused_counter: 0,
        platform: h.transcode ? "iOS" : "Android",
        player: h.transcode ? "iPhone 15" : "Living Room TV",
        ip_address: "192.168.1.20",
        bitrate: h.transcode ? 8000 : 24000,
        media_index: isTv ? h.ep : undefined,
        parent_media_index: isTv ? h.season : undefined,
        transcode_decision: h.transcode ? "transcode" : "direct play",
        watched_status: 1,
      };
    });
  return records;
}

function recentlyAdded({ tmdbId, ageDays, grain }, now) {
  const t = titleById(tmdbId);
  const base = { year: String(t.year), added_at: String(Math.floor((now - ageDays * DAY) / 1000)), rating_key: String(tmdbId * 10) };
  if (grain === "episode") {
    return { ...base, media_type: "episode", title: EPISODE_NAMES[Math.floor(ageDays * 10) % EPISODE_NAMES.length], grandparent_title: t.title, grandparent_thumb: thumbOf(tmdbId), grandparent_rating_key: String(tmdbId) };
  }
  if (grain === "season") {
    return { ...base, media_type: "season", title: "Season 1", parent_title: t.title, parent_thumb: thumbOf(tmdbId), parent_rating_key: String(tmdbId) };
  }
  return { ...base, media_type: grain === "show" ? "show" : "movie", title: t.title, thumb: thumbOf(tmdbId), guids: [`tmdb://${tmdbId}`] };
}

function tautulli(cmd, q, ctx) {
  const surprise = spaceTautulli(cmd, q, ctx.now, surpriseTautulli(cmd, q, ctx.now));
  if (surprise !== undefined) return surprise;
  const unwatched = unwatchedTautulli(cmd, q, ctx.now);
  if (unwatched !== undefined) return unwatched;
  switch (cmd) {
    case "get_activity": {
      const sessions = STREAMS.map((s) => tautulliSession(s, ctx.now, ctx.elapsedSec));
      const total = sessions.reduce((sum, s) => sum + Number(s.bandwidth), 0);
      const wan = sessions.filter((s) => s.location === "wan").reduce((sum, s) => sum + Number(s.bandwidth), 0);
      return { stream_count: String(sessions.length), total_bandwidth: total, wan_bandwidth: wan, sessions };
    }
    // Accepted and forgotten: the demo's streams never change.
    case "terminate_session":
      return {};
    case "get_users":
      return ACCOUNTS.map((u, i) => ({ ...unwatchedUsers()[i], user_id: u.id, username: u.username, friendly_name: u.name, email: u.email, user_thumb: `/users/${u.id}/avatar` }));
    case "get_libraries":
      return [
        { section_id: "1", section_type: "movie", section_name: LIBRARIES.movies.name, count: String(LIBRARIES.movies.count) },
        { section_id: "2", section_type: "show", section_name: LIBRARIES.shows.name, count: String(LIBRARIES.shows.count), child_count: String(LIBRARIES.shows.episodes) },
        { section_id: "3", section_type: "artist", section_name: LIBRARIES.music.name, count: String(LIBRARIES.music.artists), parent_count: String(LIBRARIES.music.albums), child_count: String(LIBRARIES.music.tracks) },
      ];
    case "get_history": {
      const afterMs = q.get("after") ? Date.parse(q.get("after")) : 0;
      const data = tautulliHistory(ctx.now, afterMs, Number(q.get("length") ?? 1000));
      return { recordsFiltered: data.length, recordsTotal: HISTORY.length, data };
    }
    case "get_recently_added": {
      const start = Number(q.get("start") ?? 0);
      const items = RECENTLY_ADDED.slice(start, start + Number(q.get("count") ?? 6)).map((r) => recentlyAdded(r, ctx.now));
      return { recently_added: items };
    }
    case "get_home_stats": {
      const movies = CATALOG.filter((t) => t.type === "movie").slice(0, 5);
      const shows = CATALOG.filter((t) => t.type === "tv").slice(0, 5);
      // Series by how many watched them, and one movie that only one person did.
      const popular = [9201, 9202, 9206, 9204, 9205].map((id, i) => ({ t: titleById(id), users: 6 - i }));
      const popularRow = (t, users) => ({ title: t.title, year: t.year, users_watched: users, ...(t.type === "tv" ? { grandparent_thumb: thumbOf(t.tmdbId) } : { thumb: thumbOf(t.tmdbId) }) });
      return [
        { stat_id: "popular_movies", rows: [popularRow(titleById(9102), 1)] },
        { stat_id: "popular_tv", rows: popular.map(({ t, users }) => popularRow(t, users)) },
        { stat_id: "top_movies", rows: movies.map((t, i) => ({ title: t.title, total_plays: 14 - i * 2, thumb: thumbOf(t.tmdbId) })) },
        { stat_id: "top_tv", rows: shows.map((t, i) => ({ title: t.title, total_plays: 31 - i * 4, grandparent_thumb: thumbOf(t.tmdbId) })) },
        { stat_id: "top_users", rows: USERS.slice(0, 5).map((u, i) => ({ user_id: u.id, friendly_name: u.name, user: u.username, total_plays: 42 - i * 6 })) },
      ];
    }
    case "get_metadata":
      // A key that is no catalogue title (see ./surprise.mjs for those).
      return { guids: [`tmdb://${q.get("rating_key")}`] };
    case "get_geoip_lookup":
      return q.get("ip_address") === "198.51.100.7"
        ? { city: "Ghent", region: "Flanders", country: "Belgium", code: "BE", latitude: 51.05, longitude: 3.72 }
        : { city: "Lyon", region: "Auvergne-Rhône-Alpes", country: "France", code: "FR", latitude: 45.76, longitude: 4.84 };
    case "get_tautulli_info":
      return { tautulli_version: "v2.15.1" };
    default:
      return undefined;
  }
}

// ── Overseerr ───────────────────────────────────────────────────────────────

function overseerrRequest(r, now) {
  const t = titleById(r.tmdbId);
  const u = userById(r.userId);
  const created = iso(now - r.ageHours * HOUR);
  return {
    id: r.id,
    type: t.type,
    status: r.status,
    profileId: 1,
    createdAt: created,
    updatedAt: created,
    seasons: t.type === "tv" ? (r.seasons ?? [1]).map((seasonNumber) => ({ seasonNumber })) : undefined,
    media: { id: r.tmdbId - 9000, status: r.mediaStatus, tmdbId: r.tmdbId, mediaType: t.type, ...(r.mediaStatus === 5 ? { mediaAddedAt: iso(now - (r.ageHours / 2) * HOUR) } : {}), ...(r.mediaStatus >= 4 ? { mediaUrl: `https://app.plex.tv/desktop/#!/demo/${r.tmdbId}` } : {}) },
    requestedBy: { id: u.id, displayName: u.name, plexUsername: u.username, email: u.email },
  };
}

/** Series Sonarr can be asked about (its series id is the TMDB id here). */
const SONARR_SERIES = [PARTIAL.tmdbId, 9206];

/** A discover/search/watchlist result for a catalogue title. */
function overseerrResult(t) {
  const status = mediaStatusOf(t.tmdbId);
  const date = t.year >= new Date().getFullYear() + 1 ? `${t.year}-06-20` : `${t.year}-04-18`;
  return {
    id: t.tmdbId,
    tmdbId: t.tmdbId,
    mediaType: t.type,
    ...(t.type === "tv" ? { name: t.title, firstAirDate: date } : { title: t.title, releaseDate: date }),
    voteAverage: t.rating,
    overview: t.overview,
    posterPath: `/demo-${t.tmdbId}.jpg`,
    backdropPath: `/demo-${t.tmdbId}.jpg`,
    mediaInfo: status > 1
      ? {
          status,
          ...(SONARR_SERIES.includes(t.tmdbId) ? { externalServiceId: t.tmdbId } : {}),
          ...(status >= 4 ? { mediaUrl: `https://app.plex.tv/desktop#!/demo/${t.tmdbId}` } : {}),
        }
      : undefined,
  };
}

function overseerr(parts, q, ctx, asUser, requesting, quotas) {
  const path = parts.join("/");
  if (path === "request") {
    // The earlier requests are read page by page, without a filter, of one person when asked.
    if (q.has("skip") && !q.has("filter")) {
      const all = [
        ...requesting.made.map((r) => ({ ...r, mediaStatus: r.status === 2 ? 3 : 2, ageHours: 0 })),
        ...requesting.listed([...REQUESTS, ...leavingRequests(), ...LONG_AGO]),
      ].filter((r) => !q.has("requestedBy") || r.userId === Number(q.get("requestedBy")));
      const results = all.sort((a, b) => a.ageHours - b.ageHours).slice(Number(q.get("skip")), Number(q.get("skip")) + Number(q.get("take")));
      return { pageInfo: { results: all.length }, results: results.map((r) => overseerrRequest(r, ctx.now)) };
    }
    // Only space per person reads every page.
    if (q.get("filter") === "all" && q.has("skip")) {
      const results = requesting.listed([...REQUESTS, ...spaceRequests(), ...leavingRequests()]).map((r) => overseerrRequest(r, ctx.now));
      return { pageInfo: { results: results.length }, results: results.slice(Number(q.get("skip")), Number(q.get("skip")) + Number(q.get("take"))) };
    }
    const kept = requesting.listed(REQUESTS);
    return { pageInfo: { pages: 1, pageSize: 250, results: kept.length, page: 1 }, results: [
      ...requesting.made.map((r) => overseerrRequest({ ...r, mediaStatus: r.status === 2 ? 3 : 2, ageHours: 0 }, ctx.now)),
      ...kept.map((r) => overseerrRequest(r, ctx.now)),
    ] };
  }
  if (path === "request/count") {
    const kept = requesting.listed(REQUESTS);
    const count = (fn) => kept.filter(fn).length;
    return {
      total: kept.length,
      movie: count((r) => titleById(r.tmdbId).type === "movie"),
      tv: count((r) => titleById(r.tmdbId).type === "tv"),
      pending: count((r) => r.status === 1),
      approved: count((r) => r.status === 2),
      declined: count((r) => r.status === 3),
      processing: count((r) => r.mediaStatus === 3),
      available: count((r) => r.mediaStatus === 5),
    };
  }
  if (path === "status") return { version: "1.34.0" };
  if (path === "user") {
    const known = ACCOUNTS.filter((u) => !NO_ACCOUNT.has(u.username));
    return { pageInfo: { results: known.length }, results: known.map((u) => ({ id: u.id, email: u.email, displayName: u.name, plexUsername: u.username })) };
  }
  const quota = /^user\/(\d+)\/quota$/.exec(path);
  if (quota) {
    const base = Number(quota[1]) % 4;
    // As Overseerr: 0 is no limit. A saved limit replaces the one a person starts with.
    const saved = quotas.get(Number(quota[1])) ?? {};
    const unlimited = userById(quota[1])?.username === "ada";
    const limit = (kind, start, used) => {
      const max = saved[`${kind}QuotaLimit`] ?? (unlimited ? 0 : start);
      const days = saved[`${kind}QuotaDays`] ?? 7;
      return { limit: max, days, used, remaining: max ? Math.max(0, max - used) : 0, restricted: max > 0 && used >= max };
    };
    // Milo waits for two seasons, so those count against their limit.
    const tvBefore = Number(quota[1]) === 3 ? 2 : base % 3;
    return {
      movie: limit("movie", 5, base + requesting.used(Number(quota[1]), "movie")),
      tv: limit("tv", 10, tvBefore + requesting.used(Number(quota[1]), "tv")),
    };
  }
  const media = /^(movie|tv)\/(\d+)$/.exec(path);
  if (media) {
    const t = titleById(media[2]);
    if (!t) return undefined;
    const answer = {
      ...(t.type === "tv" ? { name: t.title, firstAirDate: `${t.year}-04-18`, numberOfSeasons: Math.max(2, ...REQUESTS.filter((r) => r.tmdbId === t.tmdbId).flatMap((r) => r.seasons ?? [])) } : { title: t.title, releaseDate: `${t.year}-04-18` }),
      id: t.tmdbId,
      posterPath: `/demo-${t.tmdbId}.jpg`,
      overview: t.overview,
      mediaInfo: { id: mediaIdOf(t.tmdbId), status: mediaStatusOf(t.tmdbId) },
      ...(t.type === "tv" ? { externalIds: { tvdbId: tvdbIdOf(t.tmdbId) } } : {}),
    };
    return library.media(requesting.title(answer, t.type, t.tmdbId), t.tmdbId, ctx.now, requesting.made);
  }
  const movies = CATALOG.filter((t) => t.type === "movie");
  const shows = CATALOG.filter((t) => t.type === "tv");
  const feed = (list) => ({ page: 1, totalPages: 1, results: list.map(overseerrResult) });
  switch (path) {
    case "discover/trending":
      return feed([9104, 9103, 9107, 9202, 9109, 9101, 9207, 9201, 9108, 9204].map(titleById));
    case "discover/movies":
      return feed(movies.filter((t) => t.tmdbId !== 9110));
    case "discover/tv":
      return feed(shows);
    case "discover/movies/upcoming":
      return feed(movies.filter((t) => t.tmdbId === 9110 || t.tmdbId === 9107));
    case "discover/watchlist":
      // As Overseerr does it: the person named by X-API-User, else the first administrator.
      return feed((WATCHLISTS[asUser ?? ADMIN.id] ?? []).map(titleById));
    case "search": {
      const needle = (q.get("query") ?? "").toLowerCase();
      return feed(Object.hasOwn(ALSO_FOUND, needle) ? ALSO_FOUND[needle].map(titleById) : CATALOG.filter((t) => t.title.toLowerCase().includes(needle)));
    }
    default:
      return undefined;
  }
}

/** Who has signed in to Aerie but has no Overseerr account. */
const NO_ACCOUNT = new Set(["jonas"]);

/** Admin for the owner; the others may request (32), some with auto-approval for movies (256) or series (512). */
const PERMISSIONS = ACCOUNTS.map((u) => [u.id, u.id === ADMIN.id ? 2 : 32 + ({ 2: 256, 3: 256, 5: 256 + 512 }[u.id] ?? 0)]);
const FORBIDDEN = Symbol("forbidden");

/** GET user/{id} and POST user/{id}/settings/permissions; undefined for any other path. */
async function userPermissions(req, path, permissions) {
  const match = /^user\/(\d+)(\/settings\/permissions)?$/.exec(path);
  const id = Number(match?.[1]);
  if (!match || !permissions.has(id)) return undefined;
  if (!match[2]) return { id, permissions: permissions.get(id) };
  if (req.method === "POST") {
    // As Overseerr: nobody changes the owner.
    if (id === ADMIN.id) return FORBIDDEN;
    let raw = "";
    for await (const chunk of req) raw += chunk;
    permissions.set(id, JSON.parse(raw).permissions);
  }
  return { permissions: permissions.get(id) };
}

/** POST user/{id}/settings/main, which saves a person's request limits; undefined for anything else. */
async function userQuota(req, path, quotas) {
  const match = /^user\/(\d+)\/settings\/main$/.exec(path);
  if (!match || req.method !== "POST") return undefined;
  let raw = "";
  for await (const chunk of req) raw += chunk;
  quotas.set(Number(match[1]), JSON.parse(raw));
  return {};
}

// ── Sonarr / Radarr ─────────────────────────────────────────────────────────

/**
 * Download queue entries; progress loops with the clock (period ≈ 100 / rate seconds).
 * `QUEUE` is all the short read (the dashboard panel) gets; a read that asks for the movies
 * or series also gets `MORE_QUEUE`, with a season pack and the states a download can be in.
 */
const QUEUE = {
  sonarr: [
    { title: "Paper.Cranes.S01E04.1080p.WEB-DL.DDP5.1.H.264-DEMO", tmdbId: 9203, season: 1, episode: 4, size: 1.9 * GiB, base: 22, rate: 0.55 },
    { title: "Saltwater.Kin.S01E07.2160p.WEB-DL.DDP5.1.HEVC-DEMO", tmdbId: 9204, season: 1, episode: 7, size: 6.4 * GiB, base: 58, rate: 0.35 },
    { title: "Little.Orbit.S02E09.1080p.WEB-DL.AAC2.0.H.264-DEMO", tmdbId: 9205, season: 2, episode: 9, size: 0.8 * GiB, base: 81, rate: 0.7 },
  ],
  radarr: [
    { title: "Ember.and.Static.2025.2160p.WEB-DL.DDP5.1.Atmos.HEVC-DEMO", tmdbId: 9107, size: 18.2 * GiB, base: 37, rate: 0.25 },
    { title: "Second.Harvest.2025.1080p.BluRay.x264-DEMO", tmdbId: 9105, size: 9.6 * GiB, base: 66, rate: 0.4 },
  ],
};

const MORE_QUEUE = {
  sonarr: [
    // A season pack: one record per episode, each with the size of the whole pack.
    ...Array.from({ length: 8 }, (_, i) => ({ title: "Midnight.Ledger.S02.1080p.WEB-DL.DDP5.1.H.264-DEMO", tmdbId: 9206, season: 2, episode: i + 1, pack: "ledger-s02", size: 21.6 * GiB, base: 44, rate: 0.2 })),
    { title: "Copper.Hollow.S01E05.1080p.WEB-DL.DDP5.1.H.264-DEMO", tmdbId: 9209, season: 1, episode: 5, size: 2.4 * GiB, done: 1, state: "importBlocked", message: "Unable to identify the episode from the file name" },
    // The rest of that season, one stuck download each: here Sonarr's guess is right ("Import all").
    ...[1, 2, 3, 4, 6, 7, 8].map((episode) => ({ title: `Copper.Hollow.S01E0${episode}.1080p.WEB-DL.DDP5.1.H.264-DEMO`, tmdbId: 9209, season: 1, episode, pack: `9209-e${episode}`, size: 2.4 * GiB, done: 1, state: "importBlocked", message: "Matched to series by ID, manual import required" })),
    { title: "The.Understudies.S01E07.1080p.WEB-DL.AAC2.0.H.264-DEMO", tmdbId: 9210, season: 1, episode: 7, size: 1.7 * GiB, done: 0, status: "queued" },
  ],
  radarr: [{ title: "Night.Tram.to.Veldt.2025.2160p.WEB-DL.DDP5.1.HEVC-DEMO", tmdbId: 9104, size: 14.8 * GiB, base: 52, rate: 0.3 }],
};

function arrQueue(svc, q, ctx) {
  const full = q.get(svc === "sonarr" ? "includeSeries" : "includeMovie") === "true";
  const rows = full ? [...QUEUE[svc], ...MORE_QUEUE[svc], ...HALTED_QUEUE[svc]] : QUEUE[svc];
  return {
    page: 1,
    pageSize: Number(q.get("pageSize")) || 10,
    totalRecords: rows.length,
    records: rows.map((r, i) => {
      const pct = r.done === undefined ? (r.base + ctx.elapsedSec * r.rate) % 100 : r.done * 100;
      const etaSec = r.rate ? ((100 - pct) / r.rate) | 0 : 0;
      const record = {
        id: i + 1,
        downloadId: `demo-${r.pack ?? r.tmdbId}`,
        title: r.title,
        size: r.size,
        sizeleft: Math.round(r.size * (1 - pct / 100)),
        timeleft: hms(etaSec),
        // From the app's clock, which runs while this one may stand: the time left stays what it is here.
        estimatedCompletionTime: r.rate ? iso(ctx.appNow + etaSec * 1000) : undefined,
        status: r.status ?? (r.done === 1 ? "completed" : "downloading"),
        trackedDownloadStatus: r.message ? "warning" : "ok",
        trackedDownloadState: r.state ?? "downloading",
        statusMessages: r.message ? [{ title: r.title, messages: [r.message] }] : [],
        protocol: r.protocol ?? "usenet",
        downloadClient: r.client ?? "NZBGet",
        indexer: "Northgate (demo)",
        quality: { quality: { name: r.title.includes("2160p") ? "WEBDL-2160p" : r.title.includes("BluRay") ? "Bluray-1080p" : "WEBDL-1080p" } },
      };
      if (!full) return record;
      const t = titleById(r.tmdbId);
      if (svc === "radarr") return { ...record, movieId: t.tmdbId, movie: { title: t.title, year: t.year, tmdbId: t.tmdbId, images: cover(t.tmdbId) } };
      return {
        ...record,
        seasonNumber: r.season,
        seriesId: t.tmdbId,
        episodeId: t.tmdbId * 100 + r.episode,
        episode: { seasonNumber: r.season, episodeNumber: r.episode },
        series: { title: t.title, tmdbId: t.tmdbId, tvdbId: tvdbIdOf(t.tmdbId), images: cover(t.tmdbId) },
      };
    }),
  };
}

const DISKS = [
  { path: "/data/media", label: "Media", freeSpace: Math.round(4.32 * TiB), totalSpace: Math.round(48 * TiB) },
  { path: "/data/downloads", label: "Downloads", freeSpace: Math.round(2.1 * TiB), totalSpace: Math.round(8 * TiB) },
  { path: "/data/archive", label: "Archive", freeSpace: Math.round(4.8 * TiB), totalSpace: Math.round(16 * TiB) },
];

const cover = (id) => [{ coverType: "poster", url: `/MediaCover/${id}/poster.jpg` }];

function sonarrCalendar(now) {
  const rows = [
    [9203, 4, 5, "The Origami Audit", 0.2],
    [9201, 3, 1, "Slack Water", 1],
    [9204, 1, 8, "Spring Tide", 1.6],
    [9205, 2, 10, "Perihelion", 2.4],
    [9210, 1, 6, "Understudy's Understudy", 3.3],
    [9202, 2, 1, "First Crack", 4.5],
  ];
  return rows.map(([tmdbId, season, episode, title, days], i) => {
    const t = titleById(tmdbId);
    return {
      id: 300 + i,
      title,
      seasonNumber: season,
      episodeNumber: episode,
      airDateUtc: iso(now + days * DAY),
      monitored: true,
      hasFile: false,
      overview: t.overview,
      series: { tvdbId: tvdbIdOf(tmdbId), title: t.title, titleSlug: t.title.toLowerCase().replace(/[^a-z0-9]+/g, "-"), images: cover(tmdbId), overview: t.overview, runtime: t.runtime, year: t.year, genres: t.genres, network: t.studio, ratings: { value: t.rating } },
    };
  });
}

function radarrCalendar(now) {
  return [
    [9107, 4.2],
    [9110, 6.1],
    [9105, 2.5],
  ].map(([tmdbId, days], i) => {
    const t = titleById(tmdbId);
    return {
      id: 400 + i,
      tmdbId,
      title: t.title,
      titleSlug: t.title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      year: t.year,
      inCinemas: iso(now - 40 * DAY),
      digitalRelease: iso(now + days * DAY),
      images: cover(tmdbId),
      overview: t.overview,
      runtime: t.runtime,
      genres: t.genres,
      studio: t.studio,
      monitored: true,
      hasFile: false,
      ratings: { imdb: { value: t.rating }, tmdb: { value: t.rating } },
    };
  });
}

function arrHistory(svc, now) {
  const ids = svc === "sonarr" ? [9203, 9201, 9204, 9205, 9210, 9202, 9206, 9209] : [9107, 9105, 9106, 9102, 9108];
  return {
    records: ids.flatMap((tmdbId, i) => {
      const t = titleById(tmdbId);
      const who = svc === "sonarr" ? { series: { title: t.title } } : { movie: { title: t.title } };
      const at = now - (i * 2.1 + 0.4) * HOUR;
      return [
        { id: i * 2 + 1, eventType: "downloadFolderImported", sourceTitle: t.title, date: iso(at), ...who },
        { id: i * 2 + 2, eventType: "grabbed", sourceTitle: t.title, date: iso(at - 0.5 * HOUR), ...who },
      ];
    }),
  };
}

function arr(svc, parts, q, ctx, monitoring, held) {
  const path = parts.join("/");
  const single = monitoring.read(svc, path, q, held.read(svc, path, q, spaceSizes(svc, path, q, withOptimizeFiles(svc, path, library.arr(svc, path, q, ctx.now)), ctx.now)));
  if (single !== undefined) return unwatchedMovies(svc, path, q, single, ctx.now);
  return held.read(svc, path, q, arrLists(svc, path, q, ctx));
}

function arrLists(svc, path, q, ctx) {
  switch (path) {
    case "api/v3/queue":
      return arrQueue(svc, q, ctx);
    case "api/v3/diskspace":
      return DISKS;
    case "api/v3/health":
      return svc === "sonarr"
        ? [{ source: "IndexerStatusCheck", type: "warning", message: "Indexers unavailable due to failures: Northgate (demo)", wikiUrl: "https://wiki.servarr.com/sonarr/system#indexers-are-unavailable-due-to-failures" }]
        : radarrHealth();
    case "api/v3/calendar":
      return svc === "sonarr" ? sonarrCalendar(ctx.now) : radarrCalendar(ctx.now);
    case "api/v3/episode": {
      if (svc !== "sonarr") return undefined;
      // Two seasons in 4K for any series that is asked about.
      return [1, 2].map((seasonNumber) => ({ seasonNumber, hasFile: true, episodeFile: { size: 6 * GiB, quality: { quality: { resolution: 2160, source: "web" } } } }));
    }
    case "api/v3/history":
      return arrHistory(svc, ctx.now);
    case "api/v3/qualityprofile":
      return [{ id: 1, name: "HD-1080p" }, { id: 2, name: "Ultra-HD" }];
    case "api/v3/system/status":
      return { version: svc === "sonarr" ? "4.0.14.2939" : "5.21.1.9799" };
    default:
      return undefined;
  }
}

// ── NZBGet ──────────────────────────────────────────────────────────────────

function nzbget(method, ctx) {
  const t = ctx.now / 1000;
  switch (method) {
    case "status":
      return {
        DownloadRate: Math.round((9 + 5 * wobble(t, 3)) * 1_048_576),
        RemainingSizeMB: 11200 - Math.round(ctx.elapsedSec * 1.2),
        DownloadPaused: false,
        ServerStandBy: false,
        DownloadedSizeMB: 482_113,
        PostJobCount: 0,
        FreeDiskSpaceMB: Math.round(2.1 * TiB / 1_048_576),
        UpTimeSec: 38 * 86_400 + Math.round(ctx.elapsedSec),
      };
    default:
      return undefined;
  }
}

// ── Gatus ───────────────────────────────────────────────────────────────────

const gatusGroup = (name) => (["Gatus", "Prometheus", "Tautulli"].includes(name) ? "monitoring" : "media");
const gatusKey = (name) => `${gatusGroup(name)}_${name.toLowerCase()}`;
/** One service blips (a failed check ~3h ago) and one is down (its last checks failed); the rest are clean. */
const BLIP = { NZBGet: 38 };
const DOWN = { qBittorrent: 5 };

function gatusStatuses(now) {
  return GATUS_NAMES.map((name, n) => {
    const rand = rng(900 + n);
    const results = Array.from({ length: 50 }, (_, i) => {
      const fail = BLIP[name] === i || i >= 50 - (DOWN[name] ?? 0);
      return {
        status: fail ? 503 : 200,
        success: !fail,
        duration: Math.round((18 + rand() * 60 + (name === "Overseerr" ? 90 : 0)) * 1e6),
        timestamp: iso(now - (49 - i) * 5 * MIN),
      };
    });
    return { name, group: gatusGroup(name), key: gatusKey(name), results };
  });
}

function gatusUptime(parts) {
  const m = /^api\/v1\/endpoints\/(.+)\/uptimes\/(24h|30d)$/.exec(parts.join("/"));
  if (!m) return undefined;
  const is = (names) => Object.keys(names).some((name) => gatusKey(name) === decodeURIComponent(m[1]));
  const blip = is(BLIP);
  // Down for 25 minutes: that share of a day, and of 30 days.
  if (is(DOWN)) return String(m[2] === "24h" ? 0.9826 : 0.999);
  const ratio = m[2] === "24h" ? (blip ? 0.9965 : 1) : blip ? 0.9981 : 0.9996;
  return String(ratio);
}

// ── Prometheus ──────────────────────────────────────────────────────────────

const RAM = 64 * GiB;
const MOUNTS = [
  { mountpoint: "/mnt/media", device: "/dev/md1", size: 48 * TiB, used: 43.68 * TiB },
  { mountpoint: "/mnt/archive", device: "/dev/md2", size: 16 * TiB, used: 11.2 * TiB },
  { mountpoint: "/mnt/downloads", device: "/dev/nvme1n1p1", size: 8 * TiB, used: 5.9 * TiB },
  { mountpoint: "/", device: "/dev/nvme0n1p2", size: 1 * TiB, used: 0.31 * TiB },
];

/** Value of a node_exporter expression at time `t` (seconds). Series are smooth, bounded waves. */
function promValue(query, t) {
  if (query.includes("node_cpu_seconds_total")) return 14 + 22 * wobble(t, 1);
  if (query.includes("MemAvailable")) return (0.58 + 0.04 * wobble(t, 2)) * RAM;
  if (query.includes("node_network_transmit")) return (46 + 38 * wobble(t, 3)) * 1e6;
  if (query.includes("node_network_receive")) return (118 + 72 * wobble(t, 4)) * 1e6;
  if (query.includes("node_filesystem_size_bytes") && query.includes("avail")) return MOUNTS.reduce((s, m) => s + m.used, 0) + (t % 1000);
  if (query.includes("node_load15")) return 1.5;
  if (query.includes("node_load5")) return 1.7;
  if (query.includes("node_load1")) return 1.1 + 1.6 * wobble(t, 5);
  if (query.includes("node_boot_time_seconds")) return 38 * 86_400 + 5 * 3600;
  if (query.includes("node_memory_MemTotal_bytes")) return RAM;
  if (query.includes("node_memory_SwapTotal_bytes")) return 8 * GiB;
  if (query.includes("node_memory_SwapFree_bytes")) return 7.7 * GiB;
  if (query.includes("node_filesystem_size_bytes")) return MOUNTS.reduce((s, m) => s + m.size, 0);
  return 0;
}

function prometheus(parts, q, ctx) {
  const path = parts.join("/");
  const query = decodeURIComponent(q.get("query") ?? "");
  if (path === "api/v1/label/instance/values") return { status: "success", data: ["media-01:9100"] };
  if (path === "api/v1/query") {
    // Per-mount vectors carry the mountpoint label; everything else is a single sample.
    const perMount = /^node_filesystem_(size|avail)_bytes/.exec(query);
    if (perMount) {
      const result = MOUNTS.map((m) => ({ metric: { mountpoint: m.mountpoint, device: m.device, fstype: "xfs" }, value: [ctx.now / 1000, String(perMount[1] === "size" ? m.size : m.size - m.used)] }));
      return { status: "success", data: { resultType: "vector", result } };
    }
    return { status: "success", data: { resultType: "vector", result: [{ metric: {}, value: [ctx.now / 1000, String(promValue(query, ctx.now / 1000))] }] } };
  }
  if (path === "api/v1/query_range") {
    const start = Number(q.get("start"));
    const end = Number(q.get("end"));
    const step = Number(q.get("step")) || 60;
    // The values end at the demo's clock, not at the caller's, so a frozen demo shows the same figures every time.
    const last = Math.floor((end - start) / step);
    const values = [];
    for (let i = 0; i <= last; i++) values.push([start + i * step, String(promValue(query, ctx.now / 1000 - (last - i) * step))]);
    return { status: "success", data: { resultType: "matrix", result: [{ metric: {}, values }] } };
  }
  return undefined;
}

// ── Embedded apps ───────────────────────────────────────────────────────────

/** What an embedded app's frame shows: plainly a stand-in, nothing like the real product. */
function standInPage(name) {
  const rows = Array.from({ length: 6 }, () => "<li></li>").join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>${name} stand-in</title>
<style>body{margin:0;padding:24px;background:#1b1f2a;color:#e6e8ef;font:15px/1.5 sans-serif}h1{margin:0 0 4px;font-size:20px}p{margin:0 0 20px;color:#aeb4c4}ul{list-style:none;margin:0;padding:0;display:grid;gap:10px}li{height:52px;border:1px dashed #4a5168;border-radius:8px}@media (prefers-color-scheme:light){body{background:#f4f5f8;color:#1b1f2a}p{color:#4a5168}li{border-color:#aeb4c4}}</style>
<h1>Demo stand-in for ${name}</h1><p>This is not the real app. The demo frames this page in its place.</p><ul>${rows}</ul></html>`;
}

// ── Server ──────────────────────────────────────────────────────────────────

const SERVICE_IDS = new Set(SERVICES.map((s) => s.id));

/**
 * Start the fake upstream on 127.0.0.1. `port` 0 picks a free one. `clock` is injectable so
 * tests can pin time. `control` (a `createDemoClock()` from ./clock.mjs) lets a capture switch that clock
 * between frozen and live with `POST /__clock/<mode>`; the answer says whether the mode changed.
 * Resolves to `{ url, port, close() }`; `url` has no trailing slash.
 *
 * `appClock` is the app server's clock, which runs while a frozen `clock` stands.
 *
 * @param {{ port?: number, clock?: () => number, appClock?: () => number, control?: { set(mode: string): boolean } | null }} [options]
 */
export async function startUpstream({ port = 0, clock = Date.now, appClock = clock, control = null } = {}) {
  const startedAt = clock();

  /** Overseerr permission numbers by user id, changeable through the API as in Overseerr. */
  const permissions = new Map(PERMISSIONS);
  const quotas = new Map();
  const imports = createImports();
  const monitoring = createMonitoring(library, imports.command);
  const held = createHeld(library);
  const replacing = createReplace();
  const releases = createReleases((svc, title, searched) => replacing.grabbed(svc, title, searched, clock()));
  const queueControl = createQueueControl();
  const nzbgetQueue = createNzbget([QUEUE, MORE_QUEUE, HALTED_QUEUE].flatMap((q) => [...q.sonarr, ...q.radarr]));
  const requesting = createRequesting({ adminId: ADMIN.id, requests: REQUESTS, older: [...LONG_AGO, ...leavingRequests()] });
  const issues = createIssues();
  const bazarr = createBazarr();
  const refused = new Set();
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const [, svc, ...parts] = url.pathname.split("/").map((p) => {
      try {
        return decodeURIComponent(p);
      } catch {
        return p;
      }
    });
    const q = url.searchParams;

    const json = (body, status = 200) => {
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(body));
    };
    const image = ({ contentType, body }) => {
      res.writeHead(200, { "Content-Type": contentType, "Cache-Control": "no-store" });
      res.end(body);
    };
    const notFound = () => json({ error: "not found", path: url.pathname }, 404);

    if (svc === "__clock") {
      if (!control || req.method !== "POST") return notFound();
      try {
        return json({ mode: parts[0], changed: control.set(parts[0]) });
      } catch (err) {
        return json({ error: err.message }, 400);
      }
    }

    // `POST /__refuse/<service>/on|off`: that service answers its API with 401, as if its key was changed.
    if (svc === "__refuse") {
      const [id, mode] = parts;
      if (!control || req.method !== "POST" || (mode !== "on" && mode !== "off")) return notFound();
      if (mode === "on") refused.add(id);
      else refused.delete(id);
      return json({ service: id, mode });
    }
    if (refused.has(svc) && parts[0] === "api" && parts[2] !== "mediacover") return json({ error: "Unauthorized" }, 401);

    if (svc === "stand-in") {
      const app = SERVICES.find((s) => s.id === parts[0] && s.embed);
      if (!app) return notFound();
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      return res.end(standInPage(app.name));
    }

    // image.tmdb.org stand-in: fetch-hook.mjs rewrites the app's server-side TMDB poster fetches here.
    if (svc === "tmdb") return image(posterForRef(parts.at(-1) ?? "", parts.includes("w1280") ? "backdrop" : "poster"));

    if (!svc || !SERVICE_IDS.has(svc)) return notFound();

    try {
      const now = clock();
      const ctx = { now, appNow: appClock(), elapsedSec: (now - startedAt) / 1000 };
      // Artwork first: Tautulli's image proxy and the *arr mediacover API.
      if (svc === "tautulli" && q.get("cmd") === "pms_image_proxy") {
        const img = q.get("img") ?? "";
        const kind = q.get("fallback") === "art" ? "backdrop" : "poster";
        const avatar = /^\/users\/(\d+)\/avatar/.exec(img);
        return image(avatar ? avatarForUser(avatar[1]) : posterForRef(img, kind));
      }
      // The web-UI path stays for the visual check's base capture, which runs older app code on this harness.
      if ((svc === "sonarr" || svc === "radarr") && parts[0] === "MediaCover") return image(posterForRef(parts.join("/")));
      if ((svc === "sonarr" || svc === "radarr") && parts.slice(0, 3).join("/") === "api/v3/mediacover") {
        return image(posterForRef(parts[3] ?? "", parts[4]?.startsWith("fanart") ? "backdrop" : "poster"));
      }
      if (svc === "overseerr" && parts[0] === "images") return image(posterForRef(parts.join("/")));

      if (svc === "bazarr") {
        const answer = bazarr.handle(req.method, parts.join("/"), q);
        if (!answer) return notFound();
        return answer.status === 204 ? res.writeHead(204).end() : json(answer.body, answer.status);
      }

      if (svc === "plex") {
        const answer = plex(req.method, parts.filter(Boolean).join("/"), ctx.now);
        if (!answer) return notFound();
        return answer.body ? json(answer.body) : res.writeHead(200).end();
      }

      let data;
      if (svc === "tautulli" && parts.join("/") === "api/v2") {
        data = tautulli(q.get("cmd"), q, ctx);
        if (data !== undefined) return json({ response: { result: "success", message: null, data } });
      } else if (svc === "overseerr" && parts[0] === "api" && parts[1] === "v1") {
        data = (await userPermissions(req, parts.slice(2).join("/"), permissions)) ?? (await userQuota(req, parts.slice(2).join("/"), quotas));
        if (data === FORBIDDEN) return json({ message: "You do not have permission to modify this user" }, 403);
        data ??= await issues.handle(req, parts.slice(2).join("/"), q, req.headers["x-api-user"], ctx.now);
        if (data === BAD_QUERY) return json({ message: "Unknown query parameter" }, 400);
        data ??= await requesting.handle(req, parts.slice(2).join("/"), req.headers["x-api-user"], ACCOUNTS);
        data = held.overseerr(req, parts.slice(2).join("/"), data ?? overseerr(parts.slice(2), q, ctx, req.headers["x-api-user"], requesting, quotas));
      } else if ((svc === "sonarr" || svc === "radarr") && parts[0] === "api") {
        const release = await releases.handle(req, svc, parts.join("/"), q);
        if (release) return json(release.body, release.status);
        // What was added or removed first, then monitoring: it answers every command under its own number.
        data = await held.handle(req, svc, parts.join("/"), ctx.now);
        data ??= await monitoring.handle(req, svc, parts.join("/"), ctx.now);
        data ??= await queueControl.handle(req, svc, parts.join("/"));
        data ??= replacing.handle(req.method, parts.join("/"));
        data ??= imports.read(svc, parts.join("/"), q);
        data ??= replacing.read(svc, parts.join("/"), q, imports.apply(svc, parts.join("/"), queueControl.apply(svc, parts.join("/"), arr(svc, parts, q, ctx, monitoring, held))));
      } else if (svc === "nzbget" && parts.join("/") === "jsonrpc" && req.method === "POST") {
        let raw = "";
        for await (const chunk of req) raw += chunk;
        const { method, params } = JSON.parse(raw || "{}");
        const result = nzbgetQueue.call(method, params, ctx.elapsedSec) ?? nzbget(method, ctx);
        if (result !== undefined) return json({ version: "1.1", result });
      } else if (svc === "gatus" && parts[0] === "api") {
        if (parts.join("/") === "api/v1/endpoints/statuses") data = gatusStatuses(ctx.now);
        else {
          const text = gatusUptime(parts);
          if (text !== undefined) {
            res.writeHead(200, { "Content-Type": "text/plain" });
            return res.end(text);
          }
        }
      } else if (svc === "prometheus") {
        data = prometheus(parts, q, ctx);
      } else if (svc === "traefik" && parts.join("/") === "api/snapshot") {
        data = traefikSnapshot(ctx.now);
      }
      return data === undefined ? notFound() : json(data);
    } catch (err) {
      // Logged here, not echoed: the response must not carry stack or error details.
      console.error(`[upstream] ${url.pathname}: ${err?.stack ?? err}`);
      return json({ error: "internal error" }, 500);
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const actual = server.address().port;

  return {
    url: `http://127.0.0.1:${actual}`,
    port: actual,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      }),
  };
}
