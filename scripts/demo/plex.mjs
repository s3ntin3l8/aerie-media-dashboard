/**
 * The demo's Plex server: what lib/integrations/clients/plex.ts asks for, and the version probe.
 * Libraries are the catalogue's. Actions are accepted and forgotten, as Plex answers them: 200 with no body.
 */
import { LIBRARIES } from "./catalog.mjs";

const HOUR = 3_600_000;

/** `hoursAgo` null: it is being scanned. */
const SECTIONS = [
  { key: "1", type: "movie", title: LIBRARIES.movies.name, hoursAgo: 2 },
  { key: "2", type: "show", title: LIBRARIES.shows.name, hoursAgo: null },
  { key: "3", type: "artist", title: LIBRARIES.music.name, hoursAgo: 26 },
];

/** `interval` is in days. */
const TASKS = [
  { name: "BackupDatabase", title: "Back up the database", interval: 3, enabled: true },
  { name: "OptimizeDatabase", title: "Optimize the database", interval: 7, enabled: true },
  { name: "CleanOldBundles", title: "Remove old bundles", interval: 7, enabled: true },
  { name: "IntroMarkerGeneration", title: "Detect intros", interval: 1, enabled: true },
  { name: "DeepMediaAnalysis", title: "Deep analysis of new media", interval: 1, enabled: false },
];

const ACTIONS = [
  ["GET", /^library\/sections\/\d+\/refresh$/],
  ["PUT", /^library\/sections\/\d+\/(analyze|emptyTrash)$/],
  ["PUT", /^library\/(clean\/bundles|optimize)$/],
  ["POST", /^butler\/\w+$/],
];

/** The answer to `method path`: `{ body }`, `{}` for an accepted action, undefined when Plex has no such thing. */
export function plex(method, path, now) {
  if (method === "GET" && path === "identity") return { body: { MediaContainer: { version: "1.42.1" } } };
  if (method === "GET" && /^library\/sections\/?$/.test(path)) {
    const Directory = SECTIONS.map(({ hoursAgo, ...s }) => ({
      ...s,
      agent: "tv.plex.agents",
      refreshing: hoursAgo === null,
      scannedAt: Math.floor((now - (hoursAgo ?? 24) * HOUR) / 1000),
    }));
    return { body: { MediaContainer: { Directory } } };
  }
  if (method === "GET" && path === "butler") return { body: { ButlerTasks: { ButlerTask: TASKS } } };
  return ACTIONS.some(([verb, shape]) => verb === method && shape.test(path)) ? {} : undefined;
}
