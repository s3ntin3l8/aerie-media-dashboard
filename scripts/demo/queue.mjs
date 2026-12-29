/**
 * Downloads of the demo that don't move: one stalled, one paused. Titles nobody asked
 * for (./catalog.mjs), so no request changes its state. Only the full queue read has
 * them, like MORE_QUEUE in ./upstream.mjs.
 */
const GiB = 1024 ** 3;
const torrent = { protocol: "torrent", client: "qBittorrent" };

export const HALTED_QUEUE = {
  sonarr: [],
  radarr: [
    { ...torrent, title: "Winter.Signal.2019.1080p.BluRay.x264-DEMO", tmdbId: 9111, size: 8.4 * GiB, done: 0.18, status: "warning", message: "The download is stalled with no connections" },
    { ...torrent, title: "Fourth.Ferry.2022.2160p.BluRay.x265-DEMO", tmdbId: 9103, size: 21.3 * GiB, done: 0.47, status: "paused" },
  ],
};

/**
 * The changes the demo takes: removing queue records, starting a delayed one and
 * search commands. Removed records stay gone for as long as the demo runs.
 */
export function createQueueControl() {
  const removed = { sonarr: new Set(), radarr: new Set() };
  return {
    /** The answer to a queue change; undefined for any other request. */
    async handle(req, svc, path) {
      if (req.method === "DELETE" && path === "api/v3/queue/bulk") {
        let raw = "";
        for await (const chunk of req) raw += chunk;
        for (const id of JSON.parse(raw || "{}").ids ?? []) removed[svc].add(id);
        return {};
      }
      if (req.method === "POST" && /^api\/v3\/queue\/grab\/\d+$/.test(path)) return {};
      if (req.method === "POST" && path === "api/v3/command") return { id: 1, status: "queued" };
      return undefined;
    },
    /** The queue answer without what was removed. */
    apply(svc, path, data) {
      if (path !== "api/v3/queue" || !removed[svc].size) return data;
      const records = data.records.filter((r) => !removed[svc].has(r.id));
      return { ...data, records, totalRecords: records.length };
    },
  };
}
