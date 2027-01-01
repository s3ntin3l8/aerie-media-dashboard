import type { Snapshot } from "@/lib/data/snapshot";

/** A complete, empty snapshot. Typed, so a new Snapshot field has to be added here. */
export function emptySnapshot(over: Partial<Snapshot> = {}): Snapshot {
  return {
    services: [], nowPlaying: [], activeStreams: 0, requests: [], requestsOk: true, users: [],
    plays24h: [], bandwidth: null, storage: [], diskForecasts: [], issues: null, arrHealth: [], upcoming: [],
    topStats: null, groups: [], visibility: [], adminGroup: "admins", metrics: null, metricsSource: "prometheus",
    prometheusConfigured: false, beszelConfigured: false, beszelSystemId: null, discover: null,
    traefikDiscovered: [], traefikDismissed: [], traefikInstances: [], lokiConfigured: false,
    portainerConfigured: false,
    ...over,
  };
}
