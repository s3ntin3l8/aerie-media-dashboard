/**
 * The demo's NZBGet queue: one group per download of the demo's Radarr/Sonarr queue that NZBGet
 * fetches, marked with the same `drone` value, so the Downloads page can match them. `editqueue`
 * pauses and resumes groups for as long as the demo runs. One download can't be paused, so that
 * a refused action has a screen.
 */
const MiB = 1024 ** 2;
/** Second Harvest (./catalog.mjs). */
const REFUSES_PAUSE = 9105;

/** @param {object[]} rows queue rows of ./upstream.mjs and ./queue.mjs */
export function createNzbget(rows) {
  const downloads = new Map();
  for (const r of rows) {
    // Finished ones have left NZBGet's queue.
    if ((r.client ?? "NZBGet") !== "NZBGet" || r.done === 1) continue;
    const drone = `demo-${r.pack ?? r.tmdbId}`;
    if (!downloads.has(drone)) downloads.set(drone, r);
  }
  const groups = [...downloads].map(([drone, r], i) => ({ id: i + 1, drone, row: r, paused: r.status === "paused" }));
  const statusOf = (g) => (g.paused ? "PAUSED" : g.row.status === "queued" ? "QUEUED" : "DOWNLOADING");

  return {
    /** The result of a `listgroups` or `editqueue` call; undefined for any other method. */
    call(method, params, elapsedSec) {
      if (method === "editqueue") {
        const [command, , ids] = params ?? [];
        const found = groups.filter((g) => ids?.includes(g.id));
        if (!found.length || (command !== "GroupPause" && command !== "GroupResume")) return false;
        if (command === "GroupPause" && found.some((g) => g.row.tmdbId === REFUSES_PAUSE)) return false;
        for (const g of found) g.paused = command === "GroupPause";
        return true;
      }
      if (method !== "listgroups") return undefined;
      return groups.map((g) => {
        const { row } = g;
        const pct = row.done === undefined ? (row.base + elapsedSec * row.rate) % 100 : row.done * 100;
        return {
          NZBID: g.id,
          NZBName: row.title,
          FileSizeMB: Math.round(row.size / MiB),
          RemainingSizeMB: Math.round((row.size * (1 - pct / 100)) / MiB),
          Status: statusOf(g),
          ActiveDownloads: statusOf(g) === "DOWNLOADING" ? 4 : 0,
          Parameters: [{ Name: "drone", Value: g.drone }],
        };
      });
    },
  };
}
