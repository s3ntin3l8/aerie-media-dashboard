/**
 * The demo's `aerie.yaml`: which services Aerie knows about and where their (fake)
 * upstreams live. Server-side calls go to `internalUrl`, a loopback path on the
 * fake upstream (./upstream.mjs); `host` is only what the dashboard displays, except
 * for the embedded apps, whose frame the same fake upstream serves. So no request
 * ever leaves the machine. Services with no `apiKey` are launch-only tiles.
 * Written once per run into the scratch dir and read by Aerie's bootstrap.
 */

/** @typedef {{ id: string, name: string, cat: "stream" | "request" | "automation" | "monitor" | "infra", icon: string, version: string, note: string, apiKey?: string, logoSlug?: string, embed?: "kept" | "fresh", active?: boolean }} DemoService */

/** @type {DemoService[]} */
export const SERVICES = [
  { id: "plex", name: "Plex", cat: "stream", icon: "play_circle", logoSlug: "plex", version: "1.42.1", note: "External · launch only", apiKey: "demo-plex-key" }, // pragma: allowlist secret
  { id: "audiobookshelf", name: "Audiobookshelf", cat: "stream", icon: "headphones", logoSlug: "audiobookshelf", version: "2.19.4", note: "External · launch only" },
  { id: "overseerr", name: "Overseerr", cat: "request", icon: "playlist_add", logoSlug: "overseerr", version: "1.34.0", note: "Per-user requests", apiKey: "demo-overseerr-key" }, // pragma: allowlist secret
  { id: "sonarr", name: "Sonarr", cat: "automation", icon: "tv", logoSlug: "sonarr", version: "4.0.14", note: "TV automation", apiKey: "demo-sonarr-key", embed: "kept" }, // pragma: allowlist secret
  { id: "radarr", name: "Radarr", cat: "automation", icon: "movie", logoSlug: "radarr", version: "5.21.1", note: "Movie automation", apiKey: "demo-radarr-key", embed: "fresh" }, // pragma: allowlist secret
  { id: "prowlarr", name: "Prowlarr", cat: "automation", icon: "travel_explore", logoSlug: "prowlarr", version: "1.32.2", note: "Indexer manager" },
  { id: "nzbget", name: "NZBGet", cat: "automation", icon: "download", logoSlug: "nzbget", version: "24.5", note: "Usenet downloader" },
  { id: "qbittorrent", name: "qBittorrent", cat: "automation", icon: "downloading", logoSlug: "qbittorrent", version: "5.0.4", note: "Torrent downloader" },
  { id: "tautulli", name: "Tautulli", cat: "monitor", icon: "monitoring", logoSlug: "tautulli", version: "2.15.1", note: "Plex stats", apiKey: "demo-tautulli-key" }, // pragma: allowlist secret
  { id: "gatus", name: "Gatus", cat: "monitor", icon: "favorite", logoSlug: "gatus", version: "5.16.0", note: "Status engine" },
  { id: "prometheus", name: "Prometheus", cat: "monitor", icon: "query_stats", logoSlug: "prometheus", version: "3.2.1", note: "Metrics · admin" },
  // Last, so the other services keep their place in the seeded status history.
  { id: "bazarr", name: "Bazarr", cat: "automation", icon: "subtitles", logoSlug: "bazarr", version: "1.5.6", note: "Subtitles", apiKey: "demo-bazarr-key" }, // pragma: allowlist secret
  // Accounts only, and switched off: while Aerie has a Jellyfin it can't say what nobody watched, which empties
  // "Free up space" and every "last watched". Only the `admin-people` scene switches it on (visual/hooks.mjs).
  { id: "jellyfin", name: "Jellyfin", cat: "stream", icon: "smart_display", logoSlug: "jellyfin", version: "10.10.6", note: "Second media server", apiKey: "demo-jellyfin-key", active: false }, // pragma: allowlist secret
  // The Traefik dashboard aggregator (./traefik.mjs). Gatus doesn't check it.
  { id: "traefik", name: "Traefik", cat: "infra", icon: "alt_route", logoSlug: "traefik", version: "3.3.4", note: "Reverse proxy" },
];

/** The apps the demo admin pins (see ./admin.mjs), in the order of the rail. */
export const PINNED = ["plex", "overseerr", "sonarr", "radarr"];

/** Gatus endpoint names: the service names, so Aerie matches them to rows by name. */
export const GATUS_NAMES = SERVICES.filter((s) => s.id !== "traefik" && s.active !== false).map((s) => s.name);

const q = (value) => JSON.stringify(value);

/**
 * The YAML text. Strings are JSON-quoted (valid YAML), and `upstreamUrl` is the base
 * URL of the fake upstream, e.g. http://127.0.0.1:3931.
 */
export function aerieYaml(upstreamUrl) {
  const base = upstreamUrl.replace(/\/$/, "");
  // An embedded app is framed from `host`: a stand-in page on the fake upstream, over http.
  // The browser has to reach that loopback address itself, so under visual-kit's bridge
  // networking (Docker Desktop) the frame stays empty; host networking (Linux, CI) is fine.
  const standIn = (id) => `${base}/stand-in/${id}`;
  const entries = SERVICES.map((s) =>
    [
      `  - id: ${q(s.id)}`,
      `    name: ${q(s.name)}`,
      `    cat: ${s.cat}`,
      `    icon: ${q(s.icon)}`,
      `    logoSlug: ${q(s.logoSlug)}`,
      `    host: ${q(s.embed ? standIn(s.id).replace(/^http:\/\//, "") : `${s.id}.aerie.example`)}`,
      ...(s.embed ? [`    baseUrl: ${q(standIn(s.id))}`, `    keepAlive: ${s.embed === "kept"}`] : []),
      `    internalUrl: ${q(`${base}/${s.id}`)}`,
      `    embeddable: ${Boolean(s.embed)}`,
      `    version: ${q(s.version)}`,
      `    note: ${q(s.note)}`,
      ...(s.active === false ? ["    active: false"] : []),
      ...(s.apiKey ? [`    apiKey: ${q(s.apiKey)}`] : []),
    ].join("\n"),
  );
  return `# Generated for the throwaway demo instance; see scripts/demo/config.mjs.\nservices:\n${entries.join("\n")}\n`;
}
