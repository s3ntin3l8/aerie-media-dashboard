// ============================================================
// AERIE — job `requests`, step 1: what changed (server-only)
// What is remembered of each request, and what is news when it is
// read again. Nothing is sent from here.
// ============================================================
import "server-only";
import type { RawRequest } from "@/lib/integrations/clients/overseerr-requests";
import { DAY_MS } from "@/lib/days";

/** A request seen for the first time that is older than this is only recorded. */
export const NEW_FOR_MS = 30 * DAY_MS;
/** For the clocks of Overseerr and Aerie, when telling what was there before the first run. */
const CLOCK_MS = 10 * 60_000;

/** `failed`: Overseerr couldn't hand it on. No news of its own; "approved" goes out once it works. */
export type Standing = "pending" | "approved" | "declined" | "failed";

export interface RequestMemo {
  standing: Standing;
  /**
   * Nothing more to watch for. A movie (or a 4K request): "ready" is dealt with, and stays so.
   * A series: everything of it is there.
   */
  done: boolean;
  type: "movie" | "tv";
  is4k: boolean;
  tmdbId?: number;
  tvdbId?: number;
  /** Overseerr's id of who asked. */
  by?: number;
  byName?: string;
  seasons: number[];
  created: number;
  plex?: string;
  jellyfin?: string;
  /** When it was last read. */
  seen: number;
}

export type RequestNews = "asked" | "approved" | "declined" | "ready";

export const isOpen = (m: RequestMemo) => m.standing === "pending" || (m.standing !== "declined" && !m.done);
/** Series are told episode by episode, from what the media server has (./series.ts). */
export const byEpisode = (m: Pick<RequestMemo, "type" | "is4k">) => m.type === "tv" && !m.is4k;

export function memoOf(r: RawRequest, before: RequestMemo | undefined, now: number): RequestMemo {
  // One that was approved already stays so when handing it on fails: it isn't told twice.
  const failed = before?.standing === "approved" ? "approved" : "failed";
  const standing: Standing = r.status === 1 ? "pending" : r.status === 3 ? "declined" : r.status === 4 ? failed : "approved";
  const is4k = Boolean(r.is4k);
  const available = (is4k ? r.media?.status4k : r.media?.status) === 5;
  const type = r.type === "tv" ? "tv" : "movie";
  const done = byEpisode({ type, is4k }) ? available : Boolean(before?.done) || (standing !== "pending" && standing !== "declined" && available);
  const created = Date.parse(r.createdAt ?? "");
  return {
    standing,
    done,
    type,
    is4k,
    tmdbId: r.media?.tmdbId,
    tvdbId: r.media?.tvdbId,
    by: r.requestedBy?.id,
    byName: r.requestedBy?.displayName || r.requestedBy?.plexUsername,
    seasons: (r.seasons ?? []).map((s) => s.seasonNumber),
    created: Number.isNaN(created) ? 0 : created,
    plex: r.media?.ratingKey || undefined,
    jellyfin: r.media?.jellyfinMediaId || undefined,
    seen: now,
  };
}

/** The one message a request is due, if any. `since` is the first run; undefined during it. */
export function newsOf(before: RequestMemo | undefined, after: RequestMemo, since: number | undefined, now: number): RequestNews | undefined {
  if (since === undefined) return undefined;
  const ready = !byEpisode(after) && after.done;
  if (!before) {
    if (after.created < Math.max(since - CLOCK_MS, now - NEW_FOR_MS)) return undefined;
    // Approved when first seen was approved by itself: nobody waited for an OK.
    if (after.standing === "pending") return "asked";
    if (after.standing === "declined") return "declined";
    return ready ? "ready" : undefined;
  }
  if (after.standing === "declined") return before.standing === "declined" ? undefined : "declined";
  if (after.standing === "pending") return undefined;
  if (ready && !before.done) return "ready";
  if (after.standing !== "approved") return undefined;
  return before.standing === "approved" ? undefined : "approved";
}

/** Whether it must be written again: `seen` alone only once a day. */
export function changed(before: RequestMemo | undefined, after: RequestMemo): boolean {
  if (!before) return true;
  return after.seen - before.seen >= DAY_MS || JSON.stringify({ ...before, seen: 0 }) !== JSON.stringify({ ...after, seen: 0 });
}
