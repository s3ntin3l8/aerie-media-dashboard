import type { Snapshot } from "@/lib/data/snapshot";

/** A complete, empty snapshot. Typed, so a new Snapshot field has to be added here. */
export function emptySnapshot(over: Partial<Snapshot> = {}): Snapshot {
  return {
    services: [], nowPlaying: [], activeStreams: 0, requests: [], requestsOk: true, users: [],
    library: [], libraryAll: [], recent: [], recentAll: [], queue: [], plays24h: [], bandwidth: null,
    storage: [], issues: null, arrHealth: [], upcoming: [], downloads: [], queueSource: "arr",
    arrQueueConfigured: false, nzbgetConfigured: false, nzbgetStatus: null, qbittorrentConfigured: false,
    qbittorrent: null, topStats: null, groups: [], visibility: [], adminGroup: "admins", metrics: null,
    metricsBySource: { prometheus: null, beszel: null }, metricsSource: "prometheus",
    prometheusConfigured: false, beszelConfigured: false, beszelSystemId: null, discover: null,
    requestCounts: null, wizarr: null, prowlarr: null, agregarr: null, bazarrWanted: null, nzbhydra: null,
    lazylibrarian: null, listenarr: null, traefikConfigured: false, traefikDiscovered: [],
    traefikDismissed: [], traefikInstances: [], authentikConfigured: false, lokiConfigured: false,
    portainerConfigured: false,
    ...over,
  };
}
