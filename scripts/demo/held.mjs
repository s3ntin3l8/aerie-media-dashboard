/**
 * What was added while the demo runs, laid over the reads of ./library.mjs (and the movie list of
 * ./upstream.mjs) until the demo restarts. A search finds nothing, so an added movie stays missing.
 */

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

export function createHeld() {
  const movies = new Map(); // tmdbId -> Radarr record

  return {
    /** A read with what was added; `data` is what the demo would answer without it. */
    read(svc, path, q, data) {
      if (path === "api/v3/rootfolder") return FOLDERS[svc] ?? data;
      if (svc === "radarr" && path === "api/v3/history/movie" && movies.has(Number(q.get("movieId")))) return [];
      if (svc !== "radarr" || !Array.isArray(data)) return data;
      if (path === "api/v3/movie") {
        if (q.has("tmdbId")) {
          const added = movies.get(Number(q.get("tmdbId")));
          return added ? [added] : data;
        }
        const list = data.map((m) => movies.get(m.tmdbId) ?? m);
        // Where each of the catalogue's movies is, so "the most used folder" has an answer.
        return list.map((m) => ({ qualityProfileId: m.year >= 2024 ? 2 : 1, rootFolderPath: FOLDERS.radarr[0].path, ...m }));
      }
      return data;
    },

    /** The calls that change what is there; undefined for any other request. */
    async handle(req, svc, path) {
      if (svc !== "radarr" || path !== "api/v3/movie" || req.method !== "POST") return undefined;
      const { addOptions: _options, ...movie } = await body(req);
      const record = {
        ...movie,
        id: movie.tmdbId,
        hasFile: false,
        sizeOnDisk: 0,
        path: `${movie.rootFolderPath}/${movie.title} (${movie.year})`,
      };
      movies.set(movie.tmdbId, record);
      return record;
    },
  };
}
