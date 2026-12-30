/**
 * The demo's side of choosing another release for a problem report: history events that name the
 * files and downloads they came from, marking a grab as failed, the redownload settings, and the
 * grab just made in the history and the queue. Laid over ./library.mjs and ./upstream.mjs.
 */
import { titleById, tvdbIdOf } from "./catalog.mjs";

const fileIdOf = (recordId) => recordId * 10;
const oldDownload = (id) => `demo-old-${id}`;

export function createReplace() {
  const grabs = []; // newest last
  /** Episodes with a file that have been read, by series id. */
  const episodes = new Map();

  const event = (grab) => ({
    id: grab.id,
    eventType: "grabbed",
    date: grab.date,
    sourceTitle: grab.title,
    downloadId: grab.downloadId,
    episodeId: grab.episodeId,
    data: { indexer: "Northgate (demo)", releaseSource: "InteractiveSearch" },
  });

  const record = (grab, i) => {
    const t = titleById(grab.recordId);
    const base = {
      id: 9000 + i,
      downloadId: grab.downloadId,
      title: grab.title,
      size: 9 * 1024 ** 3,
      sizeleft: 5 * 1024 ** 3,
      status: "downloading",
      trackedDownloadStatus: "ok",
      trackedDownloadState: "downloading",
      statusMessages: [],
      protocol: "usenet",
      downloadClient: "NZBGet",
    };
    if (grab.svc === "radarr") return { ...base, movieId: t.tmdbId, movie: { title: t.title, year: t.year, tmdbId: t.tmdbId } };
    return {
      ...base,
      seriesId: t.tmdbId,
      episodeId: grab.episodeId,
      seasonNumber: grab.season,
      episode: { seasonNumber: grab.season, episodeNumber: grab.episode },
      series: { title: t.title, tmdbId: t.tmdbId, tvdbId: tvdbIdOf(t.tmdbId) },
    };
  };

  /** A file of each episode: its import and its grab. */
  const episodeEvents = (seriesId) =>
    [...(episodes.get(seriesId) ?? [])].flatMap((id) => [
      { id: id * 2 + 1, eventType: "downloadFolderImported", episodeId: id, downloadId: oldDownload(id), data: { fileId: String(id) } },
      { id: id * 2, eventType: "grabbed", episodeId: id, downloadId: oldDownload(id), sourceTitle: `${titleById(seriesId).title} (demo)`, data: { releaseSource: "Rss" } },
    ]);

  return {
    /** A release was grabbed (./releases.mjs): `searched` is what was searched for. */
    grabbed(svc, title, searched, now = Date.now()) {
      const episodeId = Number(searched.get("episodeId")) || undefined;
      const recordId = Number(searched.get("movieId") ?? searched.get("seriesId") ?? Math.floor(episodeId / 10_000));
      const n = grabs.length + 1;
      grabs.push({
        svc,
        title,
        recordId,
        episodeId,
        season: episodeId ? Math.floor(episodeId / 100) % 100 : Number(searched.get("seasonNumber")) || undefined,
        episode: episodeId ? episodeId % 100 : undefined,
        id: 1_000_000_000 + n,
        downloadId: `demo-new-${n}`,
        date: new Date(now).toISOString(),
      });
    },

    /** The calls only this makes; undefined for any other request. */
    handle(method, path) {
      if (method === "POST" && /^api\/v3\/history\/failed\/\d+$/.test(path)) return {};
      if (method === "GET" && path === "api/v3/config/downloadclient") return { autoRedownloadFailed: true, autoRedownloadFailedFromInteractiveSearch: false };
      return undefined;
    },

    /** A read with what this adds. */
    read(svc, path, q, data) {
      const mine = (id) => grabs.filter((g) => g.svc === svc && g.recordId === id);
      if (path === "api/v3/movie" && q.has("tmdbId") && Array.isArray(data)) {
        return data.map((m) => (m.movieFile ? { ...m, movieFile: { ...m.movieFile, id: fileIdOf(m.id) } } : m));
      }
      if (path === "api/v3/history/movie" && Array.isArray(data)) {
        const id = Number(q.get("movieId"));
        const old = data.map((e) => ({
          ...e,
          downloadId: oldDownload(id),
          data: e.eventType === "downloadFolderImported" ? { ...e.data, fileId: String(fileIdOf(id)) } : e.data,
        }));
        return [...mine(id).map(event), ...old];
      }
      if (path === "api/v3/episode" && q.has("seasonNumber") && Array.isArray(data)) {
        const seriesId = Number(q.get("seriesId"));
        const list = data.map((e) => (e.hasFile && e.id ? { ...e, episodeFileId: e.id } : e));
        const seen = episodes.get(seriesId) ?? episodes.set(seriesId, new Set()).get(seriesId);
        for (const e of list) if (e.episodeFileId) seen.add(e.episodeFileId);
        return list;
      }
      if (path === "api/v3/history/series" && Array.isArray(data)) {
        const id = Number(q.get("seriesId"));
        return [...mine(id).map(event), ...episodeEvents(id), ...data];
      }
      if (path === "api/v3/queue") {
        const added = grabs.filter((g) => g.svc === svc).map(record);
        return added.length ? { ...data, records: [...data.records, ...added], totalRecords: data.records.length + added.length } : data;
      }
      return data;
    },
  };
}
