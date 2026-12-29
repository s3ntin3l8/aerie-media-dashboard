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
