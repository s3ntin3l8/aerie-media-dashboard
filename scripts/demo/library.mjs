/**
 * The single records behind a title page: one movie or series as Radarr, Sonarr and Overseerr
 * answer for it (lib/media/title.ts). A title is in the library once Overseerr has it as processing
 * or further; the others are only known to the lookups. Night Tram to Veldt is on its way (it is in
 * the queue of ./upstream.mjs), Harbour Lights has several seasons. Everything is a pure function of
 * the clock.
 */
import { PARTIAL, REQUESTS, titleById, titleByTvdbId, tvdbIdOf, userById } from "./catalog.mjs";

const HOUR = 3_600_000;
const DAY = 86_400_000;
const GiB = 1024 ** 3;
const iso = (ms) => new Date(ms).toISOString();
const pad = (n) => String(n).padStart(2, "0");
const slugOf = (title) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-");

/** Seasons of a series: [here, aired and wanted, all, monitored]. */
const SEASONS = {
  9201: [[10, 10, 10, false], [10, 10, 10, true], [4, 6, 10, true]],
  [PARTIAL.tmdbId]: [[PARTIAL.have, PARTIAL.total, PARTIAL.total, true]],
};

/** Lantern Street only came with Italian sound: what the friend's report is about (./issues.mjs). */
const ITALIAN_ONLY = 9101;

/** Night Tram to Veldt is here in 1080p while the 4K one is still downloading (./upstream.mjs). */
const UPGRADING = 9104;

function file(t, name, uhd = t.year >= 2024, subtitles = "eng/ger/fre") {
  const height = uhd ? 2160 : 1080;
  return {
    size: Math.round((uhd ? 22 : 8) * GiB),
    customFormatScore: uhd ? 1400 : 620,
    quality: { quality: { name: `${uhd ? "WEBDL" : "Bluray"}-${height}p`, resolution: height } },
    sceneName: `${name}.${height}p.${uhd ? "WEB-DL.DDP5.1.Atmos.DV.HEVC" : "BluRay.DTS-HD.x264"}-DEMO`,
    mediaInfo: {
      audioCodec: uhd ? "EAC3 Atmos" : "DTS-HD MA",
      audioChannels: 5.1,
      audioLanguages: t.tmdbId === ITALIAN_ONLY ? "ita" : "eng/ger",
      subtitles,
      resolution: uhd ? "3840x2160" : "1920x1080",
      videoDynamicRange: uhd ? "HDR" : "",
      videoDynamicRangeType: uhd ? "DV HDR10" : "",
    },
  };
}

const dotted = (title) => title.replace(/[^A-Za-z0-9]+/g, ".");

function facts(t, now) {
  const images = ["poster", "fanart"].map((coverType) => ({ coverType, url: `/MediaCover/${t.tmdbId}/${coverType}.jpg` }));
  return {
    title: t.title,
    titleSlug: slugOf(t.title),
    tmdbId: t.tmdbId,
    year: t.year,
    runtime: t.runtime,
    overview: t.overview,
    genres: t.genres,
    images,
    ...(t.type === "movie"
      ? { studio: t.studio, inCinemas: iso(now - 90 * DAY), digitalRelease: iso(now - 30 * DAY) }
      : { tvdbId: tvdbIdOf(t.tmdbId), network: t.studio, firstAired: iso(now - 700 * DAY) }),
  };
}

function movieRecord(t, status, now) {
  const upgrading = t.tmdbId === UPGRADING && status < 4;
  const here = status >= 4 || upgrading;
  return {
    ...facts(t, now),
    id: t.tmdbId,
    monitored: true,
    hasFile: here,
    qualityProfileId: t.year >= 2024 ? 2 : 1,
    path: `/data/media/movies/${t.title} (${t.year})`,
    sizeOnDisk: here ? Math.round((t.year >= 2024 && !upgrading ? 22 : 8) * GiB) : 0,
    ...(here ? { movieFile: file(t, `${dotted(t.title)}.${t.year}`, ...(upgrading ? [false, "eng/fre"] : [])) } : {}),
  };
}

function seriesRecord(t, status, now) {
  const rows = SEASONS[t.tmdbId] ?? [[status === 5 ? 8 : 0, 8, 8, true]];
  const seasons = rows.map(([have, aired, total, monitored], i) => ({
    seasonNumber: i + 1,
    monitored,
    statistics: { episodeFileCount: have, episodeCount: aired, totalEpisodeCount: total, sizeOnDisk: Math.round(have * 6.1 * GiB) },
  }));
  return {
    ...facts(t, now),
    id: t.tmdbId,
    monitored: true,
    qualityProfileId: 2,
    path: `/data/media/tv/${t.title}`,
    statistics: { sizeOnDisk: seasons.reduce((n, s) => n + s.statistics.sizeOnDisk, 0) },
    seasons,
  };
}

const EPISODES = ["The Tide Table", "Low Water", "A Quiet Signal", "Winter Rules", "Paper Boats", "The Long Way Round", "Lamp Oil", "Second Shift", "Slack Water", "Harbour Master"];

/** The episodes of one season: the first ones are here, the aired ones follow, the rest are to come. */
function episodes(seasons, number, now) {
  const season = seasons.find((s) => s.seasonNumber === number);
  if (!season) return [];
  const { episodeFileCount: have, episodeCount: aired, totalEpisodeCount: total } = season.statistics;
  return Array.from({ length: total }, (_, i) => ({
    seasonNumber: number,
    episodeNumber: i + 1,
    title: EPISODES[i % EPISODES.length],
    // Weekly: the last aired one was two days ago; the seasons before ran a year earlier each.
    airDateUtc: iso(now - 2 * DAY + (i + 1 - aired) * 7 * DAY - (seasons.length - number) * 365 * DAY),
    hasFile: i < have,
    monitored: season.monitored,
  }));
}

function history(t, series, status, now) {
  const uhd = t.year >= 2024;
  const quality = { quality: { name: uhd ? "WEBDL-2160p" : "Bluray-1080p" } };
  const at = now - (status >= 4 ? 2 * DAY : 3 * HOUR);
  const event = (id, eventType, when) => ({
    id,
    eventType,
    date: iso(when),
    sourceTitle: `${dotted(t.title)}.${series ? "S01E01" : t.year}.${uhd ? "2160p.WEB-DL" : "1080p.BluRay"}-DEMO`,
    quality,
    data: eventType === "grabbed" ? { indexer: "Northgate (demo)" } : {},
    ...(series ? { episode: { seasonNumber: 1, episodeNumber: 1 } } : {}),
  });
  const grabbed = event(t.tmdbId * 10 + 1, "grabbed", at);
  return status >= 4 ? [event(t.tmdbId * 10 + 2, "downloadFolderImported", at + HOUR / 3), grabbed] : [grabbed];
}

/** @param {(tmdbId: number) => number} statusOf Overseerr media status of a catalogue title. */
export function createLibrary(statusOf) {
  const held = (t, type) => t && t.type === type && statusOf(t.tmdbId) >= 3;

  return {
    /** The reads of one title; undefined for any other request. */
    arr(svc, path, q, now) {
      if (svc === "radarr") {
        if (path === "api/v3/movie" && q.has("tmdbId")) {
          const t = titleById(q.get("tmdbId"));
          return held(t, "movie") ? [movieRecord(t, statusOf(t.tmdbId), now)] : [];
        }
        if (path === "api/v3/movie/lookup/tmdb") {
          const t = titleById(q.get("tmdbId"));
          return t?.type === "movie" ? facts(t, now) : undefined;
        }
        if (path === "api/v3/history/movie") {
          const t = titleById(q.get("movieId"));
          return t ? history(t, false, statusOf(t.tmdbId), now) : [];
        }
        return undefined;
      }
      if (path === "api/v3/series" && q.has("tvdbId")) {
        const t = titleByTvdbId(q.get("tvdbId"));
        return held(t, "tv") ? [seriesRecord(t, statusOf(t.tmdbId), now)] : [];
      }
      if (path === "api/v3/series/lookup") {
        const t = titleByTvdbId(String(q.get("term") ?? "").replace(/^tvdb:/, ""));
        return t ? [facts(t, now)] : [];
      }
      // One season; a request without a season number is answered by ./upstream.mjs.
      if (path === "api/v3/episode" && q.has("seasonNumber")) {
        const t = titleById(q.get("seriesId"));
        if (!held(t, "tv")) return [];
        const number = Number(q.get("seasonNumber"));
        const list = episodes(seriesRecord(t, statusOf(t.tmdbId), now).seasons, number, now);
        if (q.get("includeEpisodeFile") !== "true") return list;
        return list.map((e) => (e.hasFile ? { ...e, episodeFile: file(t, `${dotted(t.title)}.E${pad(e.episodeNumber)}`) } : e));
      }
      if (path === "api/v3/episodefile") {
        const t = titleById(q.get("seriesId"));
        if (!held(t, "tv")) return [];
        const count = seriesRecord(t, statusOf(t.tmdbId), now).seasons.reduce((n, s) => n + s.statistics.episodeFileCount, 0);
        return Array.from({ length: count }, (_, i) => file(t, `${dotted(t.title)}.E${pad(i + 1)}`));
      }
      if (path === "api/v3/history/series") {
        const t = titleById(q.get("seriesId"));
        return t ? history(t, true, statusOf(t.tmdbId), now) : [];
      }
      return undefined;
    },

    /** Overseerr's movie/{id} and tv/{id}: who asked and when, and where to watch. */
    media(answer, tmdbId, now, made = []) {
      const status = statusOf(tmdbId);
      const requests = (answer.mediaInfo?.requests ?? []).map((r) => {
        const own = made.find((x) => x.id === r.id);
        const asked = own ?? REQUESTS.find((x) => x.id === r.id);
        const u = userById(asked?.userId);
        return {
          ...r,
          createdAt: own?.createdAt ?? iso(now - (asked?.ageHours ?? 0) * HOUR),
          requestedBy: u && { id: u.id, displayName: u.name, plexUsername: u.username },
        };
      });
      const watch = status >= 4 ? { mediaUrl: `https://app.plex.tv/desktop#!/demo/${tmdbId}` } : {};
      return { ...answer, mediaInfo: { ...answer.mediaInfo, ...watch, requests } };
    },
  };
}
