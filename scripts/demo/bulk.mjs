/**
 * The demo's part of changing several titles at once: the quality profile sent to Radarr's and
 * Sonarr's editor calls, kept until the demo restarts. Monitoring from the same calls is kept by
 * ./monitoring.mjs.
 */
export function createProfiles() {
  const profiles = new Map(); // "radarr:9104" -> profile id

  return {
    /** An editor call's body. */
    edit(svc, ids, { qualityProfileId }) {
      if (qualityProfileId === undefined) return;
      for (const id of ids) profiles.set(`${svc}:${id}`, qualityProfileId);
    },
    /** A movie or series record with its profile. */
    laid(svc, record) {
      const profile = profiles.get(`${svc}:${record.id}`);
      return profile === undefined ? record : { ...record, qualityProfileId: profile };
    },
  };
}
