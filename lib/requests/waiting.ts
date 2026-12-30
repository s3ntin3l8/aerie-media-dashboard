// ============================================================
// AERIE — the requests waiting for a decision (server-only)
// For people with `approvals` read; the route checks that.
// ============================================================
import "server-only";
import { neutralArtwork } from "@/lib/data/redact";
import { overseerrFillDetails, overseerrRequests, overseerrUserQuota } from "@/lib/integrations/clients";
import { getServiceSecret } from "@/lib/integrations/registry";
import { expectedSize, freeSpace } from "@/lib/requests/sizes";
import { tmdbSeries, withSeriesIds } from "@/lib/media/seriesIds";
import { personKey } from "@/lib/media/spaceTypes";
import { atLeast } from "@/lib/auth/sections";
import type { WaitingList, WaitingRequest } from "@/lib/requests/waitingTypes";
import type { AppUser, MediaRequest } from "@/lib/types";

/** The extras never hold the list up longer than this; a late read still fills its cache. */
export const EXTRA_WAIT_MS = 2500;

function extra<T>(read: () => Promise<T | undefined>): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), EXTRA_WAIT_MS);
  });
  const answer = read().catch((e) => {
    console.warn(`[requests] ${e instanceof Error ? e.message : String(e)}`);
    return undefined;
  });
  return Promise.race([answer, late]).finally(() => clearTimeout(timer));
}

async function quotaOf(r: MediaRequest): Promise<WaitingRequest["quota"]> {
  const userId = Number(r.user);
  if (!Number.isInteger(userId) || userId <= 0) return undefined;
  const quotas = await overseerrUserQuota(userId);
  const q = r.kind === "series" ? quotas.tv : quotas.movie;
  return q.limit ? { used: q.used, limit: q.limit, days: q.days ?? 0 } : undefined;
}

async function waitingRequest(r: MediaRequest): Promise<WaitingRequest> {
  const [sizeBytes, freeBytes, quota] = await Promise.all([
    extra(() => expectedSize(r)),
    extra(() => freeSpace(r.kind)),
    extra(() => quotaOf(r)),
  ]);
  return {
    id: r.id,
    title: r.title,
    kind: r.kind,
    year: r.year,
    art: r.art,
    ...(r.tmdbId ? { tmdbId: r.tmdbId } : {}),
    seasons: r.seasons,
    requesterName: r.requesterName || "Someone",
    askerKey: personKey(Number(r.user)),
    askedAt: r.createdAt,
    sizeBytes,
    freeBytes,
    quota,
  };
}

export async function getWaiting(user: AppUser): Promise<WaitingList> {
  if ((await getServiceSecret("overseerr")) == null) return { items: [], ok: true, off: true };
  const all = await overseerrRequests().catch(() => null);
  if (!all) return { items: [], ok: false };
  const pending = all.filter((r) => r.status === "pending");
  // Without the titles the list is still worth showing.
  const named = await overseerrFillDetails(pending).catch(() => pending);
  const listed = await Promise.all(named.map(waitingRequest));
  const items = atLeast(user.levels, "library", "read") ? await withSeriesIds(listed, tmdbSeries) : listed;
  const result: WaitingList = { items, ok: true };
  // Artwork links name their service; a member gets the neutral form.
  return user.role === "admin" ? result : neutralArtwork(result);
}
