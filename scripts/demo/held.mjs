/**
 * What was added or removed while the demo runs, laid over the reads of ./library.mjs (single titles
 * and the full lists) until the demo restarts. A search finds nothing, so an added title stays
 * missing. Movies have a recycle bin here, series don't, so both sentences of the dialog show up.
 */
import { titleById, tvdbIdOf } from "./catalog.mjs";

/** Radarr's root folders; the first is where the catalogue's movies are. */
const FOLDERS = {
  radarr: [
    { id: 1, path: "/data/media/movies", freeSpace: Math.round(4.32 * 1024 ** 4), accessible: true },
    { id: 2, path: "/data/archive/movies", freeSpace: Math.round(2.6 * 1024 ** 4), accessible: true },
  ],
  sonarr: [{ id: 1, path: "/data/media/tv", freeSpace: Math.round(4.32 * 1024 ** 4), accessible: true }],
};

async function body(req) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return JSON.parse(raw || "{}");
}

const noFiles = (statistics) => ({ ...statistics, episodeFileCount: 0, sizeOnDisk: 0 });

export function createHeld(library) {
  const added = { radarr: new Map(), sonarr: new Map() }; // TMDB or TVDB id -> record
  const removed = { radarr: new Set(), sonarr: new Set() };
  const forgotten = new Set(); // TMDB ids whose Overseerr entry was deleted

  const idOf = (svc) => (r) => (svc === "radarr" ? r.tmdbId : r.tvdbId);
  const listOf = (svc) => (svc === "radarr" ? "movie" : "series");
  const byId = (svc) => (svc === "radarr" ? "tmdbId" : "tvdbId");
  /** The catalogue's record, whether or not it was removed; record ids are TMDB ids here. */
  const original = (svc, tmdbId, now) => {
    if (!titleById(tmdbId)) return undefined;
    const id = svc === "radarr" ? tmdbId : tvdbIdOf(tmdbId);
    return library.arr(svc, `api/v3/${listOf(svc)}`, new URLSearchParams({ [byId(svc)]: String(id) }), now)?.[0];
  };
  const current = (svc, recordId, now) => {
    const own = [...added[svc].values()].find((r) => r.id === recordId);
    if (own) return own;
    const record = original(svc, recordId, now);
    return record && !removed[svc].has(idOf(svc)(record)) ? record : undefined;
  };

  return {
    /** A read with what was added and removed; `data` is what the demo would answer without it. */
    read(svc, path, q, data) {
      if (path === "api/v3/rootfolder") return FOLDERS[svc] ?? data;
      if (svc !== "radarr" && svc !== "sonarr") return data;
      if (svc === "radarr" && path === "api/v3/history/movie" && added.radarr.has(Number(q.get("movieId")))) return [];
      if (path !== `api/v3/${listOf(svc)}` || !Array.isArray(data)) return data;
      if (q.has(byId(svc))) {
        const id = Number(q.get(byId(svc)));
        const own = added[svc].get(id);
        return own ? [own] : removed[svc].has(id) ? [] : data;
      }
      const key = idOf(svc);
      const here = new Set(data.map(key));
      const kept = data.filter((r) => added[svc].has(key(r)) || !removed[svc].has(key(r)));
      return [...kept.map((r) => added[svc].get(key(r)) ?? r), ...[...added[svc].values()].filter((r) => !here.has(key(r)))];
    },

    /** The calls that change what is there, and reads of one record; undefined for any other request. */
    async handle(req, svc, path, now, q) {
      if (path === "api/v3/config/mediamanagement") return { recycleBin: svc === "radarr" ? "/data/recycle" : "", recycleBinCleanupDays: 7 };
      const list = listOf(svc);
      const one = new RegExp(`^api/v3/${list}/(\\d+)$`).exec(path);
      if (one && req.method === "DELETE") {
        const record = current(svc, Number(one[1]), now);
        if (!record) return undefined;
        added[svc].delete(idOf(svc)(record));
        removed[svc].add(idOf(svc)(record));
        return {};
      }
      // Sonarr's single record is ./monitoring.mjs's, unless the series was added again here.
      if (one && req.method === "GET") {
        const record = current(svc, Number(one[1]), now);
        return svc === "radarr" || [...added.sonarr.values()].includes(record) ? record : undefined;
      }
      if (path !== `api/v3/${list}` || req.method !== "POST") return undefined;
      const { addOptions: _options, ...sent } = await body(req);
      const before = svc === "sonarr" ? original(svc, sent.tmdbId, now) : undefined;
      const record = {
        ...before,
        ...sent,
        id: sent.tmdbId,
        ...(svc === "radarr"
          ? { hasFile: false, sizeOnDisk: 0, isAvailable: true }
          : {
              statistics: noFiles(before?.statistics),
              seasons: (before ?? sent).seasons?.map((n) => ({ ...n, statistics: noFiles(n.statistics) })),
            }),
        added: new Date(now).toISOString(),
        sortTitle: sent.title.toLowerCase().replace(/^(the|a|an) /, ""),
        path: svc === "radarr" ? `${sent.rootFolderPath}/${sent.title} (${sent.year})` : `${sent.rootFolderPath}/${sent.title}`,
      };
      added[svc].set(idOf(svc)(record), record);
      return record;
    },

    /** Overseerr's answers without the deleted entries; DELETE /media/{id} is one of those calls. */
    overseerr(req, path, data) {
      const gone = /^media\/(\d+)$/.exec(path);
      if (gone && req.method === "DELETE") {
        forgotten.add(Number(gone[1]) + 9000);
        return {};
      }
      const title = /^(movie|tv)\/(\d+)$/.exec(path);
      if (title && data && forgotten.has(Number(title[2]))) {
        const { mediaInfo: _info, ...rest } = data;
        return rest;
      }
      if (path === "request" && data?.results) {
        return { ...data, results: data.results.filter((r) => !forgotten.has(r.media?.tmdbId)) };
      }
      return data;
    },
  };
}
