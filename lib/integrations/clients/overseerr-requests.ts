// ============================================================
// AERIE — requests as the background check reads them (server-only)
// Only ids and states, never cached. Titles are read when a message
// is written.
// ============================================================
import "server-only";
import { IntegrationError } from "../http";
import { serviceClient } from "../serviceClient";

export interface RawRequest {
  id: number;
  /** 1 waiting, 2 approved, 3 declined, 4 failed, 5 completed */
  status: number;
  type: "movie" | "tv";
  is4k?: boolean;
  createdAt?: string;
  seasons?: { seasonNumber: number }[];
  requestedBy?: { id: number; displayName?: string; plexUsername?: string; email?: string } | null;
  modifiedBy?: { id: number } | null;
  media?: {
    /** 3 processing, 4 partly, 5 available */
    status?: number;
    status4k?: number;
    tmdbId?: number;
    tvdbId?: number;
    ratingKey?: string | null;
    jellyfinMediaId?: string | null;
  };
}

/** The newest requests read on every run. */
export const RECENT_REQUESTS = 200;
const TIMEOUT_MS = 10_000;

/** All of the newest requests, or an error: an answer without a list is not an empty list. */
export async function overseerrRecentRequests(): Promise<RawRequest[]> {
  const { baseUrl, apiKey, json } = await serviceClient("overseerr");
  const data = await json<{ results?: RawRequest[] }>(`${baseUrl}/api/v1/request?take=${RECENT_REQUESTS}&sort=added`, {
    service: "overseerr",
    headers: { "X-Api-Key": apiKey },
    timeoutMs: TIMEOUT_MS,
  });
  if (!Array.isArray(data?.results)) throw new IntegrationError("overseerr", "request list has no results");
  return data.results;
}

/** One request; null when it no longer exists. */
export async function overseerrRawRequest(id: number): Promise<RawRequest | null> {
  const { baseUrl, apiKey, json } = await serviceClient("overseerr");
  try {
    return await json<RawRequest>(`${baseUrl}/api/v1/request/${id}`, {
      service: "overseerr",
      headers: { "X-Api-Key": apiKey },
      timeoutMs: TIMEOUT_MS,
    });
  } catch (e) {
    if (e instanceof IntegrationError && e.status === 404) return null;
    throw e;
  }
}

const ALL_PAGE = 100;
/** More requests than this aren't read: 10,000. */
export const ALL_MAX_PAGES = 100;

/** Every request, page by page; `complete` is false when there are more than are read. */
export async function overseerrAllRequests(): Promise<{ requests: RawRequest[]; complete: boolean }> {
  const { baseUrl, apiKey, json } = await serviceClient("overseerr");
  // A request made while reading shifts the pages, so one may come twice.
  const found = new Map<number, RawRequest>();
  for (let page = 0; page < ALL_MAX_PAGES; page++) {
    const skip = page * ALL_PAGE;
    const data = await json<{ pageInfo?: { results?: number }; results?: RawRequest[] }>(
      `${baseUrl}/api/v1/request?take=${ALL_PAGE}&skip=${skip}&filter=all&sort=added`,
      { service: "overseerr", headers: { "X-Api-Key": apiKey }, timeoutMs: TIMEOUT_MS },
    );
    if (!Array.isArray(data?.results)) throw new IntegrationError("overseerr", "request list has no results");
    for (const r of data.results) found.set(r.id, r);
    const total = data.pageInfo?.results;
    if (data.results.length === 0 || (total === undefined ? data.results.length < ALL_PAGE : skip + data.results.length >= total)) {
      return { requests: [...found.values()], complete: true };
    }
  }
  return { requests: [...found.values()], complete: false };
}
