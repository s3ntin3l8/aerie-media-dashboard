// ============================================================
// AERIE — Overseerr's lists to look around in (server-only)
// What comes out soon, the genres, and a genre's titles. Every
// list of titles is mapped and cached the same way: `overseerrList`.
// ============================================================
import "server-only";
import { serviceClient } from "../serviceClient";
import { bustCachePrefix, cached } from "./cache";
import { mapDiscoverResult, type OverseerrSearchResult } from "./overseerr";
import type { Genre, TitlePage } from "@/lib/discoverBrowse";
import type { DiscoverItem, MediaKind } from "@/lib/types";

const TTL = 60 * 60 * 1000;
/** Lists whose titles carry a request state: a request made here empties them. */
const TITLES = "overseerr:browse:";

const upstream = (kind: MediaKind) => (kind === "series" ? "tv" : "movie");
const plural = (kind: MediaKind) => (kind === "series" ? "tv" : "movies");

async function ask<T>(path: string): Promise<T> {
  const { baseUrl, apiKey, json } = await serviceClient("overseerr");
  return json<T>(`${baseUrl}/api/v1/${path}`, { service: "overseerr", headers: { "X-Api-Key": apiKey }, timeoutMs: 8000 });
}

/**
 * One page of titles from `/api/v1/{path}`, kept an hour. `kind` is for lists of one kind, whose
 * entries needn't say it. Whatever goes into `path` must have been checked by the caller.
 */
export function overseerrList(path: string, page: number, kind?: MediaKind): Promise<TitlePage> {
  return cached(`${TITLES}${path}:${page}`, TTL, async () => {
    const data = await ask<{ results?: OverseerrSearchResult[]; totalPages?: number }>(`${path}?page=${page}&language=en`);
    const results = (data.results ?? [])
      .map((r) => (kind ? { ...r, mediaType: upstream(kind) as "movie" | "tv" } : r))
      .filter((r) => r.mediaType === "movie" || r.mediaType === "tv")
      .map(mapDiscoverResult);
    return { results, page, totalPages: data.totalPages ?? 1 };
  });
}

export const overseerrUpcoming = (kind: MediaKind, page = 1): Promise<TitlePage> =>
  overseerrList(`discover/${plural(kind)}/upcoming`, page, kind);

export const overseerrByGenre = (kind: MediaKind, genreId: number, page = 1): Promise<TitlePage> =>
  overseerrList(`discover/${plural(kind)}/genre/${Math.trunc(genreId)}`, page, kind);

/**
 * A film collection's movies with their request state. Kept only a moment, and under the lists'
 * key, so a request made here empties it; after that a failure shows rather than an old state.
 */
export function overseerrCollection(tmdbId: number): Promise<DiscoverItem[]> {
  const id = Math.trunc(tmdbId);
  return cached(
    `${TITLES}collection:${id}`,
    60_000,
    async () => {
      const data = await ask<{ parts?: OverseerrSearchResult[] }>(`collection/${id}?language=en`);
      return (data.parts ?? []).map((r) => mapDiscoverResult({ ...r, mediaType: "movie" }));
    },
    { stale: false },
  );
}

/**
 * What Seerr names as going with a title, kept a day per title. Under the lists' key, so a request made
 * here empties it, and after the day a failure shows rather than an old state. Nobody's history is in it.
 */
export function overseerrRecommendations(kind: MediaKind, tmdbId: number): Promise<DiscoverItem[]> {
  const id = Math.trunc(tmdbId);
  return cached(
    `${TITLES}recommendations:${upstream(kind)}:${id}`,
    24 * TTL,
    async () => {
      const data = await ask<{ results?: OverseerrSearchResult[] }>(`${upstream(kind)}/${id}/recommendations?language=en`);
      return (data.results ?? [])
        .map((r) => ({ ...r, mediaType: r.mediaType ?? (upstream(kind) as "movie" | "tv") }))
        .filter((r) => r.mediaType === "movie" || r.mediaType === "tv")
        .map(mapDiscoverResult);
    },
    { stale: false },
  );
}

export function overseerrGenres(kind: MediaKind): Promise<Genre[]> {
  return cached(`overseerr:genres:${kind}`, TTL, async () => {
    const data = await ask<{ id: number; name?: string; backdrops?: string[] }[]>(`discover/genreslider/${upstream(kind)}?language=en`);
    return data
      .filter((g) => Number.isInteger(g.id) && g.name)
      .map((g) => ({
        id: g.id,
        kind,
        name: g.name!,
        ...(g.backdrops?.[0] ? { backdrop: `/api/artwork?svc=overseerr&kind=backdrop&ref=${encodeURIComponent(g.backdrops[0])}` } : {}),
      }));
  });
}

export function bustBrowseLists(): void {
  bustCachePrefix(TITLES);
}
