/**
 * The demo's writes for a title's page: monitoring switches and searches in Radarr and Sonarr.
 * What was switched is kept until the demo restarts and laid over the records of ./library.mjs.
 * A search starts when first asked about and has finished by the second time (no clock: the
 * demo's can be frozen), and finds nothing.
 */
import { createProfiles } from "./bulk.mjs";
import { titleById, tvdbIdOf } from "./catalog.mjs";

async function body(req) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return JSON.parse(raw || "{}");
}

/** `onCommand(svc, body)` hears of every command sent. */
export function createMonitoring(library, onCommand = () => {}) {
  const titles = new Map(); // "radarr:9104" | "sonarr:9201" -> monitored
  const seasons = new Map(); // "9201:3" -> monitored
  const episodes = new Map(); // "9201:3:4" -> monitored
  const commands = new Map();
  const profiles = createProfiles();

  const laid = (map, key, value) => (map.has(key) ? map.get(key) : value);
  const series = (s) => ({
    ...profiles.laid("sonarr", s),
    monitored: laid(titles, `sonarr:${s.id}`, s.monitored),
    seasons: s.seasons?.map((n) => ({ ...n, monitored: laid(seasons, `${s.id}:${n.seasonNumber}`, n.monitored) })),
  });
  const episode = (seriesId, e) => ({
    ...e,
    id: seriesId * 10_000 + e.seasonNumber * 100 + e.episodeNumber,
    monitored: laid(episodes, `${seriesId}:${e.seasonNumber}:${e.episodeNumber}`, laid(seasons, `${seriesId}:${e.seasonNumber}`, e.monitored)),
  });

  function setSeason(seriesId, number, monitored) {
    seasons.set(`${seriesId}:${number}`, monitored);
    // As Sonarr: the season's episodes follow it.
    for (const key of [...episodes.keys()]) if (key.startsWith(`${seriesId}:${number}:`)) episodes.delete(key);
  }

  return {
    /** A read of ./library.mjs with what was switched. */
    read(svc, path, q, data) {
      if (svc === "radarr" && path === "api/v3/movie" && Array.isArray(data)) {
        return data.map((m) => ({ ...profiles.laid("radarr", m), monitored: laid(titles, `radarr:${m.id}`, m.monitored) }));
      }
      if (svc !== "sonarr" || !Array.isArray(data)) return data;
      if (path === "api/v3/series") return data.map(series);
      if (path === "api/v3/episode" && q.has("seasonNumber")) return data.map((e) => episode(Number(q.get("seriesId")), e));
      return data;
    },

    /** The calls only monitoring makes; undefined for any other request. */
    async handle(req, svc, path, now) {
      if (svc === "radarr" && path === "api/v3/movie/editor" && req.method === "PUT") {
        const { movieIds, ...fields } = await body(req);
        profiles.edit(svc, movieIds, fields);
        if (fields.monitored !== undefined) for (const id of movieIds) titles.set(`radarr:${id}`, fields.monitored);
        return [];
      }
      if (svc === "sonarr" && path === "api/v3/series/editor" && req.method === "PUT") {
        const { seriesIds, ...fields } = await body(req);
        profiles.edit(svc, seriesIds, fields);
        if (fields.monitored !== undefined) for (const id of seriesIds) titles.set(`sonarr:${id}`, fields.monitored);
        return [];
      }
      const one = svc === "sonarr" && /^api\/v3\/series\/(\d+)$/.exec(path);
      if (one && titleById(one[1])?.type === "tv") {
        const id = Number(one[1]);
        const [record] = library.arr(svc, "api/v3/series", new URLSearchParams({ tvdbId: String(tvdbIdOf(id)) }), now);
        if (!record) return undefined;
        const before = series(record);
        if (req.method !== "PUT") return before;
        const next = await body(req);
        titles.set(`sonarr:${id}`, next.monitored);
        for (const s of next.seasons ?? []) {
          const old = before.seasons.find((x) => x.seasonNumber === s.seasonNumber);
          if (old && old.monitored !== s.monitored) setSeason(id, s.seasonNumber, s.monitored);
        }
        return next;
      }
      if (svc === "sonarr" && path === "api/v3/episode/monitor" && req.method === "PUT") {
        const { episodeIds, monitored } = await body(req);
        for (const id of episodeIds) {
          episodes.set(`${Math.floor(id / 10_000)}:${Math.floor((id % 10_000) / 100)}:${id % 100}`, monitored);
        }
        return [];
      }
      if (path === "api/v3/command" && req.method === "POST") {
        const sent = await body(req);
        const { name } = sent;
        onCommand(svc, sent);
        const id = commands.size + 1;
        commands.set(id, { svc, name, reads: 0 });
        return { id, name, status: "queued" };
      }
      const asked = /^api\/v3\/command\/(\d+)$/.exec(path);
      const command = asked && commands.get(Number(asked[1]));
      if (command && command.svc === svc) {
        command.reads += 1;
        return { id: Number(asked[1]), name: command.name, status: command.reads > 1 ? "completed" : "started" };
      }
      return undefined;
    },
  };
}
