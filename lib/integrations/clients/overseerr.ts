// ============================================================
// AERIE — Overseerr upstream client (server-only)
// Requests, discover/search, request mutations, users, issues, quotas.
// ============================================================
import "server-only";
import { IntegrationError, type HttpOpts } from "../http";
import { serviceClient, type ServiceClient } from "../serviceClient";
import { cached, bustCache } from "./cache";
import { tmdbFromGuids } from "./ui-helpers";
import { arrGet, arrMovieIndexes, arrQualityProfileMap } from "./arr";
import { fmtPercent } from "@/lib/format";
import type { MediaKind, MediaRequest, DiscoverItem, RequestStatus, QualityProfile, FileInfo, IssueItem, OverseerrQuota } from "@/lib/types";

// Cache enriched media details by "type:tmdbId".
// Titles and poster paths are effectively immutable — 1h TTL is fine.
// Module scope persists across snapshot polls within the same server process.
interface EnrichedDetails {
  title: string;
  posterPath?: string;
  year?: number;
  overview?: string;
  cachedAt: number;
  // — Overseerr media status + deep-link ids (for the Plex watchlist, which arrives
  //   without mediaInfo). Mutable-ish, but acceptably fresh for the 5-min watchlist. —
  state?: RequestStatus | null;
  plexUrl?: string;
  jellyfinItemId?: string;
  serviceUrl?: string;
  arrId?: number;
  partial?: boolean;
  backdropPath?: string;
  seasonCount?: number;
}
const enrichCache = new Map<string, EnrichedDetails>();
const ENRICH_TTL = 60 * 60 * 1000;
// On failed fetch, retry after 30s to avoid hammering a slow upstream.
const ENRICH_RETRY = 30 * 1000;
// Cap memory on a long-lived process: every unique title ever requested lands here, so evict the
// oldest (Map insertion order) once over the ceiling. ~2k entries is far above any real catalogue.
const ENRICH_CACHE_MAX = 2000;
function enrichCacheSet(key: string, val: EnrichedDetails): void {
  if (enrichCache.size >= ENRICH_CACHE_MAX && !enrichCache.has(key)) {
    const oldest = enrichCache.keys().next().value;
    if (oldest !== undefined) enrichCache.delete(oldest);
  }
  enrichCache.set(key, val);
}

// Coalesce concurrent enrichment fetches for the same title. The cold-cache window
// gets polled every 3s; without this, each poll re-issues the same TMDB roundtrips.
const enrichInflight = new Map<string, Promise<EnrichedDetails>>();

// Synchronous, read-only cache peek: returns a still-valid enrichment or undefined.
// Lets overseerrRequests serve the list immediately and background-fill misses.
function enrichPeek(type: "movie" | "tv", tmdbId: number): EnrichedDetails | undefined {
  const cached = enrichCache.get(`${type}:${tmdbId}`);
  if (cached) {
    const ttl = cached.title ? ENRICH_TTL : ENRICH_RETRY;
    if (Date.now() - cached.cachedAt < ttl) return cached;
  }
  return undefined;
}

async function enrichMedia(afetchJson: ServiceClient["json"], baseUrl: string, apiKey: string, type: "movie" | "tv", tmdbId: number): Promise<EnrichedDetails> {
  const cacheKey = `${type}:${tmdbId}`;
  const peek = enrichPeek(type, tmdbId);
  if (peek) return peek;
  const existing = enrichInflight.get(cacheKey);
  if (existing) return existing;
  const p = (async () => {
    try {
      const details = await afetchJson<OverseerrMediaDetails>(
        `${baseUrl}/api/v1/${type}/${tmdbId}`,
        { service: "overseerr", headers: { "X-Api-Key": apiKey }, timeoutMs: 15000 },
      );
      const dateStr = details.releaseDate || details.firstAirDate || "";
      const mi = details.mediaInfo;
      const result: EnrichedDetails = {
        title: details.title || details.name || "",
        posterPath: details.posterPath ?? undefined,
        year: dateStr ? Number(dateStr.slice(0, 4)) : undefined,
        overview: details.overview || undefined,
        cachedAt: Date.now(),
        state: mediaStatusToState(mi?.status),
        partial: type === "tv" && mi?.status === PARTIALLY_AVAILABLE,
        backdropPath: details.backdropPath ?? undefined,
        seasonCount: details.numberOfSeasons,
        plexUrl: mi?.mediaUrl ?? mi?.plexUrl,
        jellyfinItemId: mi?.jellyfinMediaId,
        serviceUrl: mi?.serviceUrl,
        arrId: mi?.externalServiceId,
      };
      enrichCacheSet(cacheKey, result);
      return result;
    } catch {
      const fallback: EnrichedDetails = { title: "", cachedAt: Date.now() };
      enrichCacheSet(cacheKey, fallback);
      return fallback;
    } finally {
      enrichInflight.delete(cacheKey);
    }
  })();
  enrichInflight.set(cacheKey, p);
  return p;
}

// Bounded background enrichment: a cold request list can have hundreds of uncached
// items. Rather than fire them all at once (a burst that can overwhelm Overseerr,
// especially right after a DNS/upstream hiccup), drain the misses through a small
// worker pool. Deduped against in-flight + already-queued keys so repeated polls
// during the cold window don't stack duplicate work.
const ENRICH_CONCURRENCY = 6;
const enrichQueue: Array<() => Promise<unknown>> = [];
const enrichQueued = new Set<string>();
let enrichActive = 0;
function pumpEnrichQueue(): void {
  while (enrichActive < ENRICH_CONCURRENCY && enrichQueue.length > 0) {
    const job = enrichQueue.shift()!;
    enrichActive++;
    void job().finally(() => {
      enrichActive--;
      pumpEnrichQueue();
    });
  }
}
function queueEnrich(afetchJson: ServiceClient["json"], baseUrl: string, apiKey: string, type: "movie" | "tv", tmdbId: number): void {
  const key = `${type}:${tmdbId}`;
  if (enrichQueued.has(key) || enrichInflight.has(key)) return; // already pending
  enrichQueued.add(key);
  enrichQueue.push(() => enrichMedia(afetchJson, baseUrl, apiKey, type, tmdbId).finally(() => enrichQueued.delete(key)));
  pumpEnrichQueue();
}

const OVERSEERR_STATUS: Record<number, MediaRequest["status"]> = { 1: "pending", 2: "approved", 3: "declined", 4: "failed" };

/**
 * A request waiting for a decision, or declined, stays that whatever the title does: another
 * season or another person's request can have put it in the library meanwhile.
 */
function requestStatus(r: OverseerrRequest): MediaRequest["status"] {
  if (r.status === 1) return "pending";
  if (r.status === 3) return "declined";
  if (r.media?.status === 5) return "available";
  if (r.media?.status === 3 || r.media?.status === 4) return "processing";
  return OVERSEERR_STATUS[r.status] ?? "approved";
}

// Cache resolved quality profile names (profileId → name) for 1 hour.
// Radarr (movies) and Sonarr (TV) have independent profile ID spaces so we keep
// separate maps and select by request type when resolving a name.
interface QualityProfileMaps { movie: Record<number, string>; tv: Record<number, string> }
const QUALITY_PROFILES_TTL = 60 * 60 * 1000;

function overseerrQualityProfiles(afetchJson: ServiceClient["json"], baseUrl: string, apiKey: string): Promise<QualityProfileMaps> {
  return cached("overseerr:qualityprofiles:maps", QUALITY_PROFILES_TTL, async () => {
    // Primary: call Radarr/Sonarr directly — gets ALL profiles, not just the active one.
    // Falls back to Overseerr settings (active profile only) if *arr isn't configured in AERIE.
    const settingsFallback = (arr: "radarr" | "sonarr") => async () => {
      type S = { activeProfileId?: number; activeProfileName?: string };
      const rows = await afetchJson<S[]>(`${baseUrl}/api/v1/settings/${arr}`, { service: "overseerr", headers: { "X-Api-Key": apiKey }, timeoutMs: 5000 }).catch(() => [] as S[]);
      const m: Record<number, string> = {};
      for (const e of rows) if (e.activeProfileId != null && e.activeProfileName) m[e.activeProfileId] = e.activeProfileName;
      return m;
    };
    const [movieMap, tvMap] = await Promise.all([
      arrQualityProfileMap("radarr").catch(settingsFallback("radarr")),
      arrQualityProfileMap("sonarr").catch(settingsFallback("sonarr")),
    ]);
    return { movie: movieMap, tv: tvMap };
  });
}

async function fetchServiceProfiles(afetchJson: ServiceClient["json"], baseUrl: string, apiKey: string, arr: "radarr" | "sonarr"): Promise<QualityProfile[]> {
  const DEFAULT: QualityProfile = { id: "default", label: "Default", sub: "Overseerr default", icon: "auto_awesome", def: true };

  // Primary: call *arr directly — fast, full list, no Overseerr service-proxy ping.
  const direct = await arrQualityProfileMap(arr).catch(() => null);
  if (direct && Object.keys(direct).length > 0) {
    const live = Object.entries(direct).map(([id, name]) => ({ id, label: name, sub: "", icon: "high_quality" as const }));
    return [DEFAULT, ...live];
  }

  // Fallback: Overseerr service proxy (pings *arr — slow, but works when *arr isn't
  // configured separately in AERIE).
  const h = { "X-Api-Key": apiKey };
  const get = <T>(url: string) => afetchJson<T>(url, { service: "overseerr", headers: h, timeoutMs: 20000 });
  type SvcEntry = { id: number };
  type ProfileEntry = { id: number; name?: string };
  const svcs = await get<SvcEntry[]>(`${baseUrl}/api/v1/service/${arr}`).catch(() => [] as SvcEntry[]);
  if (svcs.length > 0) {
    const raw = await get<ProfileEntry[]>(`${baseUrl}/api/v1/service/${arr}/${svcs[0].id}/profiles`).catch(() => [] as ProfileEntry[]);
    const live: QualityProfile[] = raw.filter((p) => p.id != null && p.name).map((p) => ({ id: String(p.id), label: p.name!, sub: "", icon: "high_quality" }));
    if (live.length > 0) return [DEFAULT, ...live];
  }

  // Last resort: Overseerr settings (active profile only).
  type SettingsEntry = { activeProfileId?: number; activeProfileName?: string };
  const settings = await afetchJson<SettingsEntry[]>(`${baseUrl}/api/v1/settings/${arr}`, { service: "overseerr", headers: h, timeoutMs: 5000 }).catch(() => [] as SettingsEntry[]);
  const fromSettings: QualityProfile[] = settings
    .filter((e) => e.activeProfileId != null && e.activeProfileName)
    .map((e) => ({ id: String(e.activeProfileId!), label: e.activeProfileName!, sub: "active profile", icon: "high_quality" }));
  return [DEFAULT, ...fromSettings];
}

// ── Overseerr — requests ───────────────────────────────────
interface OverseerrRequest {
  id: number;
  type: "movie" | "tv";
  status: number; // 1 pending, 2 approved, 3 declined, 4 failed
  // Overseerr enriches `media` with watch/service deep-links for synced items —
  // free to read from the payload we already fetch (no extra upstream calls).
  // NB: the Plex web link is `mediaUrl` (app.plex.tv/...); `plexUrl` is not present.
  media?: {
    id?: number;
    status?: number;
    tmdbId?: number;
    mediaType?: string;
    mediaUrl?: string;
    plexUrl?: string;
    jellyfinMediaId?: string;
    ratingKey?: string;
    serviceUrl?: string;
    mediaAddedAt?: string;
    /** the *arr's internal id (Radarr movie id / Sonarr series id). */
    externalServiceId?: number;
  };
  requestedBy?: { id: number; displayName?: string; plexUsername?: string; email?: string };
  createdAt?: string;
  updatedAt?: string;
  seasons?: Array<{ seasonNumber: number }>;
  profileId?: number;
}

export interface OverseerrRequestDetails {
  id: number;
  requesterId?: number;
  requesterEmail?: string;
  status: MediaRequest["status"];
  seasons?: number[];
}

interface OverseerrMediaDetails {
  title?: string;       // movies
  name?: string;        // tv shows
  posterPath?: string;
  backdropPath?: string;
  releaseDate?: string;  // movies
  firstAirDate?: string; // tv shows
  overview?: string;
  numberOfSeasons?: number; // tv shows
  mediaInfo?: { status?: number; mediaUrl?: string; plexUrl?: string; jellyfinMediaId?: string; ratingKey?: string; serviceUrl?: string; externalServiceId?: number };
}

interface OverseerrSearchResult {
  id: number;
  mediaType: "movie" | "tv" | "person";
  title?: string;
  name?: string;
  releaseDate?: string;
  firstAirDate?: string;
  voteAverage?: number;
  overview?: string;
  posterPath?: string;
  backdropPath?: string;
  mediaInfo?: { status?: number; mediaUrl?: string; plexUrl?: string; jellyfinMediaId?: string; ratingKey?: string; serviceUrl?: string; externalServiceId?: number };
}

const PARTIALLY_AVAILABLE = 4;

// Overseerr MediaStatus → our request state.
function mediaStatusToState(status?: number): RequestStatus | null {
  if (status === 5 || status === 4) return "available";
  if (status === 3) return "approved";
  if (status === 2) return "pending";
  return null;
}

const backdropUrl = (path: string) => `/api/artwork?svc=overseerr&kind=backdrop&ref=${encodeURIComponent(path)}`;

function mapDiscoverResult(r: OverseerrSearchResult): DiscoverItem {
  const date = r.releaseDate || r.firstAirDate || "";
  const partial = r.mediaType === "tv" && r.mediaInfo?.status === PARTIALLY_AVAILABLE;
  return {
    ...(partial ? { partial } : {}),
    ...(r.backdropPath ? { backdrop: backdropUrl(r.backdropPath) } : {}),
    id: String(r.id),
    title: r.title || r.name || `#${r.id}`,
    kind: r.mediaType === "tv" ? "series" : "movie",
    year: date ? Number(date.slice(0, 4)) : 0,
    rating: r.voteAverage ? Math.round(r.voteAverage * 10) / 10 : 0,
    state: mediaStatusToState(r.mediaInfo?.status),
    overview: r.overview || "",
    art: r.posterPath ? `/api/artwork?svc=overseerr&ref=${encodeURIComponent(r.posterPath)}` : undefined,
    plexUrl: r.mediaInfo?.mediaUrl ?? r.mediaInfo?.plexUrl,
    jellyfinItemId: r.mediaInfo?.jellyfinMediaId,
    serviceUrl: r.mediaInfo?.serviceUrl,
    arrId: r.mediaInfo?.externalServiceId,
  };
}

/** Live quality profiles for a request kind (movie = Radarr, TV = Sonarr). Cached 1h. */
function overseerrProfiles(arr: "radarr" | "sonarr"): Promise<QualityProfile[]> {
  return cached(`overseerr:profiles:${arr}`, QUALITY_PROFILES_TTL, async () => {
    const { baseUrl, apiKey, json: afetchJson } = await serviceClient("overseerr");
    return fetchServiceProfiles(afetchJson, baseUrl, apiKey, arr);
  });
}
export const overseerrMovieProfiles = (): Promise<QualityProfile[]> => overseerrProfiles("radarr");
export const overseerrTvProfiles = (): Promise<QualityProfile[]> => overseerrProfiles("sonarr");

// Overseerr's /api/v1/request endpoint is slow only when cold (~10s after idle, ~300ms warm).
// Stale-while-revalidate keeps the snapshot instant: serve the last-known list, refresh in the
// background. Mutations bustCache("overseerr:requests") so approvals/cancels reflect at once.
export async function overseerrRequests(): Promise<MediaRequest[]> {
  return cached("overseerr:requests", 10_000, fetchOverseerrRequests);
}

async function fetchOverseerrRequests(): Promise<MediaRequest[]> {
  const { baseUrl, apiKey, json: afetchJson } = await serviceClient("overseerr");
  const [data, profileMaps, movieIndexes] = await Promise.all([
    afetchJson<{ results: OverseerrRequest[] }>(`${baseUrl}/api/v1/request?take=250&sort=added`, {
      service: "overseerr",
      headers: { "X-Api-Key": apiKey },
      timeoutMs: 10000,
    }),
    overseerrQualityProfiles(afetchJson, baseUrl, apiKey!).catch(() => ({ movie: {}, tv: {} } as { movie: Record<number, string>; tv: Record<number, string> })),
    arrMovieIndexes().catch(() => ({ fileIndex: new Map<number, FileInfo>(), profileIndex: new Map<number, number>() })),
  ]);
  const { fileIndex, profileIndex } = movieIndexes;
  const results = data.results ?? [];

  // Cosmetic media details (title/poster/year/overview) are immutable and cached 1h.
  // Serve whatever is already cached and background-fill misses (coalesced) so the
  // snapshot never blocks on a cold per-item TMDB fan-out — the list itself (status,
  // requester, date) is always fresh from the fetch above. Misses fill in next poll.
  const enriched: EnrichedDetails[] = results.map((r) => {
    if (!r.media?.tmdbId) return { title: "", cachedAt: 0 };
    const hit = enrichPeek(r.type, r.media.tmdbId);
    if (hit) return hit;
    queueEnrich(afetchJson, baseUrl, apiKey!, r.type, r.media.tmdbId); // bounded background fill
    return { title: "", cachedAt: 0 };
  });

  return results.map((r, i) => {
    const { title, posterPath, year, overview } = enriched[i];
    const fallbackYear = r.createdAt ? new Date(r.createdAt).getFullYear() : 0;
    const seasons = r.seasons?.map((s) => s.seasonNumber).filter((n) => n > 0);
    return {
      id: `os-${r.id}`,
      title: title || `Request ${r.id}`,
      kind: r.type === "tv" ? "series" : "movie",
      year: year ?? fallbackYear,
      user: String(r.requestedBy?.id ?? "unknown"),
      status: requestStatus(r),
      requested: r.createdAt ? new Date(r.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "",
      art: posterPath ? `/api/artwork?svc=overseerr&ref=${encodeURIComponent(posterPath)}` : undefined,
      requesterName: r.requestedBy?.displayName || r.requestedBy?.plexUsername || r.requestedBy?.email?.split("@")[0],
      requesterEmail: r.requestedBy?.email,
      seasons: seasons && seasons.length > 0 ? seasons : undefined,
      overview: overview || undefined,
      qualityProfile: (() => {
        const map = profileMaps[r.type === "tv" ? "tv" : "movie"];
        // Prefer Overseerr's stored profileId; fall back to Radarr's assigned profile
        // (covers requests created via AERIE where no explicit profileId was submitted).
        const pid = r.profileId ?? (r.type === "movie" && r.media?.tmdbId ? profileIndex.get(r.media.tmdbId) : undefined);
        return pid != null ? (map[pid] ?? `Profile ${pid}`) : undefined;
      })(),
      ...(r.type === "tv" && r.media?.status === PARTIALLY_AVAILABLE ? { partial: true } : {}),
      mediaOverseerrId: r.media?.id,
      tmdbId: r.media?.tmdbId,
      plexUrl: r.media?.mediaUrl ?? r.media?.plexUrl,
      jellyfinItemId: r.media?.jellyfinMediaId,
      serviceUrl: r.media?.serviceUrl,
      arrId: r.media?.externalServiceId,
      modified: r.updatedAt ?? r.createdAt,
      ...(r.media?.mediaAddedAt ? { addedAt: r.media.mediaAddedAt } : {}),
      fileInfo: r.type === "movie" && r.media?.tmdbId ? fileIndex.get(r.media.tmdbId) : undefined,
    };
  });
}

/**
 * The list is served before all titles and posters are read. For the few requests of one
 * person it is worth waiting for them, and for the season count of a show that can still be
 * changed or asked for again.
 */
export async function overseerrFillDetails(requests: MediaRequest[]): Promise<MediaRequest[]> {
  const bare = (r: MediaRequest) => r.title === `Request ${r.id.replace(/^os-/, "")}`;
  const open = (r: MediaRequest) => r.kind === "series" && (r.status === "pending" || r.status === "declined");
  const wanted = (r: MediaRequest) => r.tmdbId != null && (bare(r) || open(r));
  if (!requests.some(wanted)) return requests;
  const { baseUrl, apiKey, json } = await serviceClient("overseerr");
  return Promise.all(requests.map(async (r) => {
    if (!wanted(r)) return r;
    const d = await enrichMedia(json, baseUrl, apiKey!, r.kind === "series" ? "tv" : "movie", r.tmdbId!);
    const counted = open(r) && d.seasonCount ? { ...r, seasonCount: d.seasonCount } : r;
    if (!bare(r) || !d.title) return counted;
    return {
      ...counted,
      title: d.title,
      year: d.year ?? r.year,
      overview: d.overview,
      art: d.posterPath ? `/api/artwork?svc=overseerr&ref=${encodeURIComponent(d.posterPath)}` : r.art,
    };
  }));
}

// ── Overseerr — discover/search + request create/approve/decline ──

/**
 * Resolve a single DiscoverItem from Overseerr by TMDB id (used when opening the
 * detail modal from a library widget that only knows the TMDB id). Carries the same
 * mediaInfo enrichment (state, watch links, arrId) as search results.
 */
export async function overseerrMediaByTmdb(tmdbId: number, kind: MediaKind): Promise<DiscoverItem | null> {
  const { baseUrl, apiKey, json: afetchJson } = await serviceClient("overseerr");
  const path = kind === "series" ? "tv" : "movie";
  const r = await afetchJson<OverseerrSearchResult & { numberOfSeasons?: number }>(
    `${baseUrl}/api/v1/${path}/${tmdbId}`,
    { service: "overseerr", headers: { "X-Api-Key": apiKey }, timeoutMs: 8000 },
  );
  const item = mapDiscoverResult({ ...r, id: tmdbId, mediaType: kind === "series" ? "tv" : "movie" });
  if (kind === "series" && r.numberOfSeasons) item.seasons = r.numberOfSeasons;
  return item;
}

export async function overseerrSearch(query: string): Promise<DiscoverItem[]> {
  const { baseUrl, apiKey, json: afetchJson } = await serviceClient("overseerr");
  const data = await afetchJson<{ results: OverseerrSearchResult[] }>(
    `${baseUrl}/api/v1/search?query=${encodeURIComponent(query || "a")}&page=1&language=en`,
    { service: "overseerr", headers: { "X-Api-Key": apiKey }, timeoutMs: 12000 },
  );
  return (data.results ?? [])
    .filter((r) => r.mediaType === "movie" || r.mediaType === "tv")
    .slice(0, 20)
    .map(mapDiscoverResult);
}

// ── Overseerr — discover (trending / popular / upcoming) ──────
async function fetchDiscover(svc: ServiceClient, path: string, limit = 20): Promise<DiscoverItem[]> {
  const data = await svc.json<{ results: OverseerrSearchResult[] }>(
    `${svc.baseUrl}/api/v1/discover/${path}?page=1&language=en`,
    { service: "overseerr", headers: { "X-Api-Key": svc.apiKey ?? "" }, timeoutMs: 8000 },
  );
  return (data.results ?? [])
    .filter((r) => r.mediaType === "movie" || r.mediaType === "tv")
    .slice(0, limit)
    .map(mapDiscoverResult);
}

/** Cached Overseerr discover feed: `key` names the cache slot, `path` is the /discover/<path> route. */
function cachedDiscover(key: string, path: string): Promise<DiscoverItem[]> {
  return cached(`overseerr:discover:${key}`, QUALITY_PROFILES_TTL, async () => fetchDiscover(await serviceClient("overseerr"), path, 20));
}

export const overseerrTrending = (): Promise<DiscoverItem[]> => cachedDiscover("trending", "trending");
export const overseerrPopularMovies = (): Promise<DiscoverItem[]> => cachedDiscover("popularMovies", "movies");
export const overseerrPopularTv = (): Promise<DiscoverItem[]> => cachedDiscover("popularTv", "tv");
export const overseerrUpcomingMovies = (): Promise<DiscoverItem[]> => cachedDiscover("upcomingMovies", "movies/upcoming");

// ── Overseerr — request mutations (delete / edit) ─────────────
export async function overseerrDeleteRequest(requestId: number): Promise<void> {
  const { baseUrl, apiKey, json: afetchJson } = await serviceClient("overseerr");
  await afetchJson(`${baseUrl}/api/v1/request/${requestId}`, { service: "overseerr", method: "DELETE", headers: { "X-Api-Key": apiKey } });
}

export async function overseerrRequestDetails(requestId: number): Promise<OverseerrRequestDetails> {
  const { baseUrl, apiKey, json: afetchJson } = await serviceClient("overseerr");
  const r = await afetchJson<OverseerrRequest>(`${baseUrl}/api/v1/request/${requestId}`, {
    service: "overseerr",
    headers: { "X-Api-Key": apiKey },
  });
  const seasons = r.seasons?.map((s) => s.seasonNumber).filter((n) => n > 0);
  return {
    id: r.id,
    requesterId: r.requestedBy?.id,
    requesterEmail: r.requestedBy?.email,
    status: requestStatus(r),
    seasons: seasons && seasons.length > 0 ? seasons : undefined,
  };
}

export async function overseerrEditRequest(requestId: number, changes: { seasons?: number[]; profileId?: number }): Promise<void> {
  const { baseUrl, apiKey, json: afetchJson } = await serviceClient("overseerr");
  const body: Record<string, unknown> = {};
  if (changes.seasons !== undefined) body.seasons = changes.seasons.length ? changes.seasons : "all";
  if (changes.profileId !== undefined) body.profileId = changes.profileId;
  await afetchJson(`${baseUrl}/api/v1/request/${requestId}`, { service: "overseerr", method: "PUT", headers: { "X-Api-Key": apiKey }, body });
}

// ── Overseerr — request counts ────────────────────────────────
export interface RequestCounts {
  total: number;
  pending: number;
  approved: number;
  processing: number;
  failed: number;
  available: number;
}

export async function overseerrRequestCounts(): Promise<RequestCounts> {
  return cached("overseerr:requestCounts", 3 * 60 * 1000, async () => {
    const { baseUrl, apiKey, json: afetchJson } = await serviceClient("overseerr");
    const data = await afetchJson<Record<string, number>>(`${baseUrl}/api/v1/request/count`, {
      service: "overseerr",
      headers: { "X-Api-Key": apiKey },
    });
    return {
      total: data.total ?? 0,
      pending: data.pending ?? 0,
      approved: data.approved ?? 0,
      processing: data.processing ?? 0,
      failed: (data.failed ?? 0) + (data.unavailable ?? 0),
      available: data.available ?? 0,
    };
  });
}

// ── Overseerr — Plex watchlist ────────────────────────────────
// Read as the person (X-API-User): a bare API key would answer with the administrator's list, so
// there is no way to call this without saying whose. Cached per person.
export const watchlistCacheKey = (userId: number) => `overseerr:watchlist:${userId}`;

export async function overseerrWatchlist(userId: number): Promise<DiscoverItem[]> {
  // An empty header would be ignored by Overseerr, which then answers for the administrator.
  if (!Number.isInteger(userId) || userId <= 0) return [];
  return cached(watchlistCacheKey(userId), 5 * 60 * 1000, async () => {
    const { baseUrl, apiKey, json: afetchJson } = await serviceClient("overseerr");
    const data = await afetchJson<{ results: (OverseerrSearchResult & { tmdbId?: number })[] }>(
      `${baseUrl}/api/v1/discover/watchlist?page=1`,
      { service: "overseerr", headers: { "X-Api-Key": apiKey, "X-API-User": String(userId) }, timeoutMs: 8000 },
    );
    const raw = (data.results ?? [])
      .filter((r) => r.mediaType === "movie" || r.mediaType === "tv")
      .slice(0, 50);
    // Watchlist items come from Plex and arrive WITHOUT mediaInfo, so mapDiscoverResult
    // can't see the request/library status — always enrich by TMDB id to resolve the
    // real Overseerr state + deep-link ids (and any missing art/year).
    return Promise.all(raw.map(async (r) => {
      const base = mapDiscoverResult({ ...r, id: r.tmdbId ?? r.id });
      const tmdbId = r.tmdbId ?? r.id;
      if (!tmdbId) return base;
      const type = r.mediaType === "tv" ? "tv" : "movie";
      const enriched = await enrichMedia(afetchJson, baseUrl, apiKey, type, tmdbId);
      return {
        ...base,
        year: base.year || enriched.year || 0,
        art: base.art ?? (enriched.posterPath ? `/api/artwork?svc=overseerr&ref=${encodeURIComponent(enriched.posterPath)}` : undefined),
        // status + deep-link ids resolved from the per-title detail (watchlist lacks them)
        state: base.state ?? enriched.state ?? null,
        ...(base.partial || enriched.partial ? { partial: true } : {}),
        backdrop: base.backdrop ?? (enriched.backdropPath ? backdropUrl(enriched.backdropPath) : undefined),
        plexUrl: base.plexUrl ?? enriched.plexUrl,
        jellyfinItemId: base.jellyfinItemId ?? enriched.jellyfinItemId,
        serviceUrl: base.serviceUrl ?? enriched.serviceUrl,
        arrId: base.arrId ?? enriched.arrId,
      };
    }));
  });
}

export async function overseerrCreateRequest(input: { tmdbId: number; mediaType: "movie" | "tv"; seasons?: number[]; userId?: number; profileId?: number }): Promise<{ status: number; mediaStatus?: number }> {
  const { baseUrl, apiKey, json: afetchJson } = await serviceClient("overseerr");
  const body: Record<string, unknown> = { mediaType: input.mediaType, mediaId: input.tmdbId };
  if (input.mediaType === "tv") body.seasons = input.seasons && input.seasons.length ? input.seasons : "all";
  if (input.profileId) body.profileId = input.profileId;
  // A bare API key acts as the first administrator. X-API-User makes Overseerr apply that user's own
  // permissions and limits. No `userId` in the body: it is refused without manage-requests rights.
  const headers: Record<string, string> = { "X-Api-Key": apiKey };
  if (input.userId) headers["X-API-User"] = String(input.userId);
  // The POST response is the created MediaRequest: `status` is 1 pending / 2 approved
  // (auto-approve), so the caller can tell whether the request needs approval.
  const res = await afetchJson<{ status?: number; media?: { status?: number } }>(`${baseUrl}/api/v1/request`, { service: "overseerr", method: "POST", headers, body });
  return { status: typeof res?.status === "number" ? res.status : 1, mediaStatus: res?.media?.status };
}

export async function overseerrReview(requestId: number, action: "approve" | "decline"): Promise<void> {
  const { baseUrl, apiKey, json: afetchJson } = await serviceClient("overseerr");
  await afetchJson(`${baseUrl}/api/v1/request/${requestId}/${action}`, { service: "overseerr", method: "POST", headers: { "X-Api-Key": apiKey } });
}

export async function overseerrComment(mediaId: number, message: string): Promise<void> {
  const { baseUrl, apiKey, json: afetchJson } = await serviceClient("overseerr");
  await afetchJson(`${baseUrl}/api/v1/comment`, { service: "overseerr", method: "POST", headers: { "X-Api-Key": apiKey }, body: { message, mediaId } });
}

// ── Overseerr — users (for portal↔Overseerr identity matching) ──
export interface OverseerrUser {
  id: number;
  email?: string;
  displayName?: string;
  plexUsername?: string;
}
interface OverseerrUserApi {
  id: number;
  email?: string;
  displayName?: string;
  plexUsername?: string;
}

// Cache the user list briefly — getSnapshot polls every 12s and submitRequest may
// also call this; a short TTL avoids hammering /api/v1/user on every poll.
const USERS_TTL = 5 * 60 * 1000;
const USERS_PAGE = 100;
// Stops an upstream that never ends its list (e.g. one that ignores `skip`).
const USERS_MAX_PAGES = 100;

export function overseerrUsers(): Promise<OverseerrUser[]> {
  // Every page or nothing: a failed page throws, so a partial list is never cached.
  return cached("overseerr:users", USERS_TTL, async () => {
    const { baseUrl, apiKey, json: afetchJson } = await serviceClient("overseerr");
    const users: OverseerrUser[] = [];
    let skip = 0;
    for (let page = 0; page < USERS_MAX_PAGES; page++) {
      const data = await afetchJson<{ pageInfo?: { results?: number }; results?: OverseerrUserApi[] }>(
        `${baseUrl}/api/v1/user?take=${USERS_PAGE}&skip=${skip}`,
        { service: "overseerr", headers: { "X-Api-Key": apiKey } },
      );
      const results = data?.results;
      if (!Array.isArray(results)) throw new IntegrationError("overseerr", "user list has no results");
      users.push(...results.map((u) => ({ id: u.id, email: u.email, displayName: u.displayName, plexUsername: u.plexUsername })));
      skip += results.length;
      const total = data.pageInfo?.results;
      if (results.length === 0 || (total != null && skip >= total)) return users;
    }
    throw new IntegrationError("overseerr", "user list did not end");
  });
}

// ── Overseerr — open issues (cached) ───────────────────────
interface OverseerrIssueApi {
  id: number;
  issueType?: number;
  status?: number;
}

export async function overseerrIssues(): Promise<{ open: number; items: IssueItem[] }> {
  return cached("overseerr:issues", 3 * 60 * 1000, async () => {
    const { baseUrl, apiKey, json: afetchJson } = await serviceClient("overseerr");
    const data = await afetchJson<{ pageInfo?: { results?: number }; results?: OverseerrIssueApi[] }>(
      `${baseUrl}/api/v1/issue?take=20&filter=open&sort=added`,
      { service: "overseerr", headers: { "X-Api-Key": apiKey } },
    );
    const items: IssueItem[] = (data.results ?? []).map((i) => ({ id: i.id, issueType: i.issueType ?? 0, status: i.status ?? 0 }));
    return { open: data.pageInfo?.results ?? items.length, items };
  });
}

export async function overseerrVersion(): Promise<string | null> {
  return cached("overseerr:version", 30 * 60 * 1000, async () => {
    const { baseUrl, apiKey, json: afetchJson } = await serviceClient("overseerr");
    const d = await afetchJson<{ version?: string }>(`${baseUrl}/api/v1/status`, {
      service: "overseerr",
      headers: { "X-Api-Key": apiKey },
    });
    return normalizeVersion(d.version);
  });
}

/** Pure helper: find the Overseerr user id whose email matches `email` (case-insensitive). */
export function matchOverseerrUserId(users: OverseerrUser[], email: string | undefined): number | undefined {
  if (!email) return undefined;
  const key = email.trim().toLowerCase();
  if (!key) return undefined;
  return users.find((u) => u.email?.trim().toLowerCase() === key)?.id;
}

// ── Overseerr — per-user quota (read + write) ──────────────
interface OverseerrQuotaApi {
  limit: number;
  days: number;
  used: number;
  remaining: number;
  restricted: boolean;
}

function mapQuota(q: OverseerrQuotaApi): OverseerrQuota {
  return { limit: q.limit === 0 ? null : q.limit, days: q.days, used: q.used, remaining: q.remaining, restricted: q.restricted };
}

/** Fetch the current movie + TV quota for an Overseerr user. Cached 3 min per user. */
export async function overseerrUserQuota(overseerrUserId: number): Promise<{ movie: OverseerrQuota; tv: OverseerrQuota }> {
  return cached(`overseerr:quota:${overseerrUserId}`, 3 * 60 * 1000, async () => {
    const { baseUrl, apiKey, json: afetchJson } = await serviceClient("overseerr");
    const raw = await afetchJson<{ movie: OverseerrQuotaApi; tv: OverseerrQuotaApi }>(
      `${baseUrl}/api/v1/user/${overseerrUserId}/quota`,
      { service: "overseerr", headers: { "X-Api-Key": apiKey } },
    );
    return { movie: mapQuota(raw.movie), tv: mapQuota(raw.tv) };
  });
}

export interface OverseerrQuotaSettings {
  movieQuotaLimit: number | null;
  movieQuotaDays: number;
  tvQuotaLimit: number | null;
  tvQuotaDays: number;
}

/** Write movie + TV quota settings for an Overseerr user, then bust the local cache. */
export async function overseerrUpdateUserQuota(overseerrUserId: number, settings: OverseerrQuotaSettings): Promise<void> {
  const { baseUrl, apiKey, json: afetchJson } = await serviceClient("overseerr");
  await afetchJson(`${baseUrl}/api/v1/user/${overseerrUserId}/settings/main`, {
    service: "overseerr",
    method: "POST",
    headers: { "X-Api-Key": apiKey },
    body: {
      movieQuotaLimit: settings.movieQuotaLimit ?? 0,
      movieQuotaDays: settings.movieQuotaDays,
      tvQuotaLimit: settings.tvQuotaLimit ?? 0,
      tvQuotaDays: settings.tvQuotaDays,
    },
  });
  bustCache(`overseerr:quota:${overseerrUserId}`);
}

/** Strip a leading "v"/"V" so stored versions are bare (the UI prepends its own "v"). */
function normalizeVersion(v: string | undefined | null): string | null {
  if (!v) return null;
  const s = v.trim().replace(/^v/i, "");
  // dev builds: "develop-{fullSHA}" → "develop-{7chars}"
  const dev = s.match(/^(develop-[0-9a-f]{7})[0-9a-f]*/i);
  return (dev ? dev[1] : s) || null;
}

/** Clear the Overseerr enrichCache (used by the barrel clearCache). */
export function clearEnrichCache(): void {
  enrichCache.clear();
  enrichInflight.clear();
  enrichQueued.clear();
  enrichQueue.length = 0;
  enrichActive = 0;
}