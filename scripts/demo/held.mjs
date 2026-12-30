/**
 * What was added while the demo runs, laid over the reads of ./library.mjs (single titles and the
 * full movie list) until the demo restarts. A search finds nothing, so an added movie stays missing.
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
        const here = new Set(data.map((m) => m.tmdbId));
        return [...data.map((m) => movies.get(m.tmdbId) ?? m), ...[...movies.values()].filter((m) => !here.has(m.tmdbId))];
      }
      return data;
    },

    /** The calls that change what is there; undefined for any other request. */
    async handle(req, svc, path, now) {
      if (svc !== "radarr" || path !== "api/v3/movie" || req.method !== "POST") return undefined;
      const { addOptions: _options, ...movie } = await body(req);
      const record = {
        ...movie,
        id: movie.tmdbId,
        hasFile: false,
        sizeOnDisk: 0,
        isAvailable: true,
        added: new Date(now).toISOString(),
        sortTitle: movie.title.toLowerCase().replace(/^(the|a|an) /, ""),
        path: `${movie.rootFolderPath}/${movie.title} (${movie.year})`,
      };
      movies.set(movie.tmdbId, record);
      return record;
    },
  };
}
