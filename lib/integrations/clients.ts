// ============================================================
// AERIE — upstream integration clients (server-only)
// Barrel re-export: every client module is imported here so existing
// `import { … } from "@/lib/integrations/clients"` calls remain unchanged.
// The individual modules live under ./clients/ and carry `import "server-only"`.
// ============================================================

// — TTL cache infrastructure —
export { cached, bustCache, clearTtlCache } from "./clients/cache";

// — Shared helpers —
export { tmdbFromGuids, n, cleanLayout } from "./clients/ui-helpers";

// — Gatus —
export type { ServiceHealth } from "./clients/gatus";
export { gatusHealth } from "./clients/gatus";

// — Traefik —
export { hostsFromRule, parseCertMetric, traefikRoutesFromAggregator, traefikInstances, traefikRoutesFor, traefikRoutes } from "./clients/traefik";

// — Authentik —
export { appHost, resolveAccess, authentikApps } from "./clients/authentik";

// — Loki —
export { lokiSelectorFor, lokiTail } from "./clients/loki";

// — Tautulli —
export type { TautulliActivity, PlexUserAvatar, TautulliPlays } from "./clients/tautulli";
export { tautulliActivity, tautulliUsers, tautulliPlays24h, tautulliStreamHistory, tautulliHomeStats } from "./clients/tautulli";

// — Jellyfin —
export { jellyfinNowPlaying } from "./clients/jellyfin";

// — Audiobookshelf —
export { audiobookshelfNowPlaying } from "./clients/audiobookshelf";

// — *arr (Sonarr / Radarr) —
export { arrDiskSpace, arrHealth, arrCalendar, arrHistory, sonarrSeasonQuality, sonarrEpisodeCounts, arrMovieIndexes, arrQualityProfileMap } from "./clients/arr";

// — Overseerr —
export type { OverseerrRequestDetails, OverseerrUser, OverseerrQuotaSettings } from "./clients/overseerr";
export { overseerrMovieProfiles, overseerrTvProfiles, overseerrRequests, overseerrFillDetails, overseerrSearch, overseerrTrending, overseerrPopularMovies, overseerrPopularTv, overseerrDeleteRequest, overseerrRequestDetails, overseerrEditRequest, overseerrWatchlist, watchlistCacheKey, overseerrCreateRequest, overseerrReview, overseerrUsers, overseerrIssues, overseerrVersion, matchOverseerrUserId, overseerrUserQuota, overseerrUpdateUserQuota, clearEnrichCache } from "./clients/overseerr";
export { overseerrPermissions, overseerrSetPermissions } from "./clients/overseerr-permissions";
export { overseerrUpcoming, overseerrGenres, overseerrByGenre, overseerrRecommendations, bustBrowseLists } from "./clients/overseerr-discover";

// — Recently added, for the start page —
export { tautulliAddedSince, jellyfinAddedSince } from "./clients/recent";

// — Download clients (NZBGet + qBittorrent) —
export { splitQbitCreds } from "./clients/download";

// — Monitoring (Prometheus + Beszel) —
export type { NodeMetrics } from "./clients/monitoring";
export { prometheusQuery, prometheusQueryAll, prometheusRange, prometheusInstances, prometheusMetrics, beszelSystems, beszelMetrics, splitBeszelCreds } from "./clients/monitoring";

// — Listenarr —
export { listenarrHealth } from "./clients/listenarr";

// — Version detection —
export { detectVersion, probeVersion } from "./clients/version";

// — Plex admin maintenance —
export type { PlexSection, PlexButlerTask } from "./clients/plex";
export { plexSections, plexButlerTasks, plexScanSection, plexAnalyzeSection, plexEmptyTrash, plexCleanBundles, plexOptimizeDb, plexRunButlerTask } from "./clients/plex";

// — Portainer container control (admin-only restart) —
export type { PortainerEndpoint, PortainerContainer } from "./clients/portainer";
export { portainerEndpoints, portainerContainers, portainerRestartContainer } from "./clients/portainer";

// — "Surprise me": Tautulli commands and Jellyfin's items and accounts —
export type { JellyfinLibraryItem, JellyfinUser } from "./clients/surprise";
export { tautulliCommand, jellyfinItems, jellyfinUsers } from "./clients/surprise";

// — Compose clearCache to clear both TTL and enrich caches (tests use this between cases) —
import { clearTtlCache } from "./clients/cache";
import { clearEnrichCache } from "./clients/overseerr";

/** Drop every cached entry (TTL + Overseerr enrich). Tests use this between cases. */
export function clearCache(): void {
  clearTtlCache();
  clearEnrichCache();
}