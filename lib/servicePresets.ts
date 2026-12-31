// ============================================================
// AERIE — Known service presets (client-safe; NO "server-only")
// Single source of truth for per-service-type metadata shared by the
// Admin view (which services need a key → #36 smart-warn) and the
// service add/edit modal (secret-field label/hint/placeholder → #37).
// ============================================================

/** The shape of the value stored in a service's secret field (drives the modal's field
 *  label/hint/placeholder and the colon-pair format validation):
 *  - "apiKey"   → a single token (the default for any service without an explicit kind)
 *  - "userpass" → a colon-separated pair stored in the same field (user:password / email:password) */
export type SecretKind = "apiKey" | "userpass"; // pragma: allowlist secret

export interface ServicePreset {
  cat: string;
  icon: string;
  logoSlug: string;
  /** Optional secret-field descriptor. Absent → a plain required "apiKey".
   *  `optional: true` → the service can run without a stored secret (no-auth / optional auth),
   *  so the Admin "configured" indicator stays neutral instead of warning. Note this is
   *  orthogonal to `kind`: NZBGet is `userpass` *and* optional. */
  secret?: { kind: SecretKind; optional?: boolean; label?: string; hint?: string; placeholder?: string };
  /** Where in the service itself to find its key. */
  keyAt?: string;
}

const USERPASS_EMAIL: ServicePreset["secret"] = {
  kind: "userpass",
  label: "Credentials",
  hint: "format: email:password",
  placeholder: "email:password",
};
const USERPASS_USER: ServicePreset["secret"] = {
  kind: "userpass",
  label: "Credentials",
  hint: "format: username:password",
  placeholder: "username:password",
};
// Token-based but auth is optional (these run no-auth too) → never warn on a missing key.
const OPTIONAL_APIKEY: ServicePreset["secret"] = { kind: "apiKey", optional: true };
// Plex: panels are fed by Tautulli/Overseerr; the only direct call is the unauthenticated
// /identity version probe. A token is accepted (future-proofing) but never required → optional.
const PLEX_TOKEN: ServicePreset["secret"] = {
  kind: "apiKey",
  optional: true,
  label: "Plex token",
  hint: "optional — Plex data comes via Tautulli/Overseerr",
  placeholder: "X-Plex-Token (optional)",
};

// Known service presets applied to blank fields when the name matches.
export const SERVICE_PRESETS: Record<string, ServicePreset> = {
  jellyfin:      { cat: "stream",     icon: "smart_display", logoSlug: "jellyfin", keyAt: "Dashboard, API Keys" },
  emby:          { cat: "stream",     icon: "smart_display", logoSlug: "emby" },
  plex:          { cat: "stream",     icon: "smart_display", logoSlug: "plex", secret: PLEX_TOKEN },
  tautulli:      { cat: "monitor",    icon: "bar_chart",     logoSlug: "tautulli", keyAt: "Settings, Web Interface" },
  overseerr:     { cat: "request",    icon: "add_circle",    logoSlug: "overseerr", keyAt: "Settings, General" },
  jellyseerr:    { cat: "request",    icon: "add_circle",    logoSlug: "jellyseerr", keyAt: "Settings, General" },
  sonarr:        { cat: "automation", icon: "live_tv",       logoSlug: "sonarr", keyAt: "Settings, General" },
  radarr:        { cat: "automation", icon: "movie",         logoSlug: "radarr", keyAt: "Settings, General" },
  lidarr:        { cat: "automation", icon: "library_music", logoSlug: "lidarr", keyAt: "Settings, General" },
  readarr:       { cat: "automation", icon: "menu_book",     logoSlug: "readarr", keyAt: "Settings, General" },
  listenarr:     { cat: "automation", icon: "headphones",    logoSlug: "listenarr" },
  prowlarr:      { cat: "automation", icon: "search",        logoSlug: "prowlarr", keyAt: "Settings, General" },
  nzbget:        { cat: "automation", icon: "download",      logoSlug: "nzbget", secret: { ...USERPASS_USER, optional: true } },
  qbittorrent:   { cat: "automation", icon: "downloading",   logoSlug: "qbittorrent", secret: USERPASS_USER },
  nzbhydra:      { cat: "automation", icon: "manage_search", logoSlug: "nzbhydra2" },
  nzbhydra2:     { cat: "automation", icon: "manage_search", logoSlug: "nzbhydra2" },
  bazarr:        { cat: "automation", icon: "subtitles",     logoSlug: "bazarr", keyAt: "Settings, General" },
  whisparr:      { cat: "automation", icon: "movie",         logoSlug: "whisparr", keyAt: "Settings, General" },
  agregarr:      { cat: "automation", icon: "collections",   logoSlug: "agregarr" },
  wizarr:        { cat: "automation", icon: "person_add",    logoSlug: "wizarr" },
  audiobookshelf:{ cat: "stream",     icon: "headphones",    logoSlug: "audiobookshelf" },
  beszel:        { cat: "infra",      icon: "home",          logoSlug: "beszel", secret: USERPASS_EMAIL },
  gatus:         { cat: "monitor",    icon: "monitor_heart", logoSlug: "gatus", secret: OPTIONAL_APIKEY },
  prometheus:    { cat: "infra",      icon: "query_stats",   logoSlug: "prometheus", secret: OPTIONAL_APIKEY },
  grafana:       { cat: "infra",      icon: "monitoring",    logoSlug: "grafana" },
  // Loki: log aggregation. The HTTP API can run open or behind auth, so the secret is optional.
  // A stored value is sent as a Bearer token, or as HTTP Basic when it contains a ":" (user:pass).
  loki:          { cat: "monitor",    icon: "receipt_long",  logoSlug: "loki", secret: { kind: "apiKey", optional: true, label: "Auth token", hint: "optional — Bearer token, or user:password for Basic", placeholder: "token or user:password (optional)" } },
  // Portainer: container management. The stored apiKey is a Portainer access token (X-API-Key),
  // used by the admin-only container-restart control (no Docker socket mounted into AERIE).
  portainer:     { cat: "infra",      icon: "dns",           logoSlug: "portainer", keyAt: "My account, Access tokens", secret: { kind: "apiKey", label: "API token", hint: "Portainer access token — Settings → My account → Access tokens", placeholder: "ptr_…" } },
  traefik:       { cat: "infra",      icon: "router",        logoSlug: "traefik", secret: { ...USERPASS_USER, optional: true } },
  // The traefik-dashboard-aggregator: one upstream that merges every Traefik node's /api into a
  // single /api/snapshot. A distinct logoSlug keeps it OUT of the per-instance "traefik" scrape;
  // traefikRoutes() prefers this source when present. No built-in auth (optional basicAuth front).
  traefikaggregator: { cat: "infra", icon: "router",        logoSlug: "traefik-aggregator", secret: { ...USERPASS_USER, optional: true } },
  authentik:     { cat: "infra",      icon: "shield_person", logoSlug: "authentik", secret: { kind: "apiKey", label: "API token", hint: "superuser token (Bearer)", placeholder: "paste Authentik API token" } },
  nextcloud:     { cat: "infra",      icon: "cloud",         logoSlug: "nextcloud" },
  homeassistant: { cat: "infra",      icon: "home",          logoSlug: "home-assistant" },
  uptimekuma:    { cat: "monitor",    icon: "monitor_heart", logoSlug: "uptime-kuma" },
};

/** Match a service name or id (normalized: lowercased, separators stripped) to a known preset. */
export function matchPreset(nameOrId: string): ServicePreset | null {
  const key = nameOrId.toLowerCase().replace(/[\s\-_.]/g, "");
  return SERVICE_PRESETS[key] ?? null;
}

/** True when a service is a Traefik source (raw instance or dashboard-aggregator). The logo is
 *  cosmetic (any traefik icon — "traefik", "traefik-proxy", … — or none), so candidacy also accepts
 *  the id/name signal: changing the icon never drops a source from discovery. raw-vs-aggregator is
 *  then resolved per-source by probing /api/snapshot (see traefikIsAggregator in clients.ts). */
export function isTraefikSource(c: { id: string; name: string; logoSlug?: string | null }): boolean {
  return /traefik/i.test(c.logoSlug ?? "") || /traefik/i.test(c.id) || /traefik/i.test(c.name);
}

/** True when a service's type is expected to have a stored key/credential.
 *  Services flagged `optional` (no-auth / optional auth) return false; unknown/custom
 *  services default to true (assume a key is wanted). A `logoSlug` fallback lets renamed
 *  instances (e.g. `traefik-dockerhost`, logoSlug "traefik") still resolve to their preset. */
export function serviceRequiresKey(nameOrId: string, logoSlug?: string | null): boolean {
  const preset = matchPreset(nameOrId) ?? (logoSlug ? matchPreset(logoSlug) : null);
  return preset?.secret?.optional !== true;
}
