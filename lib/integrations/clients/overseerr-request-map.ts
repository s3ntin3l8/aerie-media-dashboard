// ============================================================
// AERIE — what a raw request says about itself (server-only)
// The one mapping for the request list and the page-by-page read.
// ============================================================
import "server-only";
import type { MediaRequest } from "@/lib/types";

/** What both reads get of a request. */
export interface RequestPayload {
  id: number;
  type: "movie" | "tv";
  /** 1 waiting, 2 approved, 3 declined, 4 failed, 5 completed */
  status: number;
  createdAt?: string;
  updatedAt?: string;
  seasons?: { seasonNumber: number }[];
  requestedBy?: { id: number; displayName?: string; plexUsername?: string; email?: string } | null;
  media?: {
    /** 3 processing, 4 partly, 5 available */
    status?: number;
    tmdbId?: number;
    mediaAddedAt?: string;
    /** the *arr's internal id (Radarr movie id / Sonarr series id). */
    externalServiceId?: number;
  } | null;
}

const OVERSEERR_STATUS: Record<number, MediaRequest["status"]> = { 1: "pending", 2: "approved", 3: "declined", 4: "failed" };

/**
 * A request waiting for a decision, or declined, stays that whatever the title does: another
 * season or another person's request can have put it in the library meanwhile.
 */
export function requestStatus(r: Pick<RequestPayload, "status" | "media">): MediaRequest["status"] {
  if (r.status === 1) return "pending";
  if (r.status === 3) return "declined";
  if (r.media?.status === 5) return "available";
  if (r.media?.status === 3 || r.media?.status === 4) return "processing";
  return OVERSEERR_STATUS[r.status] ?? "approved";
}

/** Its title was in the library and no longer is (7 is Seerr's "deleted"; 5 a completed request). */
function isGone(r: Pick<RequestPayload, "status" | "media">): boolean {
  if (r.status === 1 || r.status === 3) return false;
  const media = r.media?.status ?? 1;
  return media === 7 || (media === 1 && (r.status === 5 || Boolean(r.media?.mediaAddedAt)));
}

/** Everything but the title's own details (title, year, artwork, links). */
export function requestFields(r: RequestPayload) {
  const seasons = r.seasons?.map((s) => s.seasonNumber).filter((n) => n > 0);
  return {
    id: `os-${r.id}`,
    kind: r.type === "tv" ? ("series" as const) : ("movie" as const),
    user: String(r.requestedBy?.id ?? "unknown"),
    status: requestStatus(r),
    requested: r.createdAt ? new Date(r.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "",
    requesterName: r.requestedBy?.displayName || r.requestedBy?.plexUsername || r.requestedBy?.email?.split("@")[0],
    seasons: seasons?.length ? seasons : undefined,
    createdAt: r.createdAt,
    tmdbId: r.media?.tmdbId,
    arrId: r.media?.externalServiceId,
    modified: r.updatedAt ?? r.createdAt,
    ...(r.media?.mediaAddedAt ? { addedAt: r.media.mediaAddedAt } : {}),
    ...(r.type === "tv" && r.media?.status === 4 ? { partial: true } : {}),
    ...(isGone(r) ? { gone: true } : {}),
  };
}
