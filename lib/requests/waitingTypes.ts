// ============================================================
// AERIE — requests waiting for a decision: types and texts
// (client-safe). Filled by lib/requests/waiting.ts.
// ============================================================
import { periodText } from "@/lib/requests/dialog";
import type { MediaKind } from "@/lib/types";

/** The longest reason for declining, checked on the server too. */
export const MAX_REASON = 300;

export const REASON_SUGGESTIONS = [
  "It takes too much space right now.",
  "We already have something like it.",
  "It isn’t out yet. Please ask again later.",
  "There is no good copy of it yet.",
];

export interface WaitingRequest {
  /** `os-<n>`, what the actions take. */
  id: string;
  title: string;
  kind: MediaKind;
  year: number;
  art?: string;
  tmdbId?: number;
  /** Series: the TVDB id, when known. */
  tvdbId?: number;
  seasons?: number[];
  requesterName: string;
  /** Who asked, as GET /api/library/space/people keys people. */
  askerKey?: string;
  /** ISO time it was asked for. */
  askedAt?: string;
  // — extras: absent when they couldn't be read —
  /** Expected size in 4K. */
  sizeBytes?: number;
  freeBytes?: number;
  /** How much of their limit the person has used. */
  quota?: { used: number; limit: number; days: number };
}

export interface WaitingList {
  items: WaitingRequest[];
  /** false when the requests could not be read, so an empty list says nothing. */
  ok: boolean;
  /** No Overseerr to ask. */
  off?: boolean;
}

/** "About 24 GB" */
export function aboutSize(bytes: number): string {
  const tb = bytes / 1024 ** 4;
  if (tb >= 1) return `About ${tb.toFixed(1)} TB`;
  return `About ${Math.max(1, Math.round(bytes / 1024 ** 3))} GB`;
}

export function freeText(bytes: number): string {
  const tb = bytes / 1024 ** 4;
  return `${tb >= 1 ? `${tb.toFixed(1)} TB` : `${Math.round(bytes / 1024 ** 3)} GB`} is free.`;
}

export const sizeBasis = (kind: MediaKind) => `Based on similar ${kind === "series" ? "series" : "movies"}.`;

export function quotaText(kind: MediaKind, q: NonNullable<WaitingRequest["quota"]>): string {
  const unit = `${kind === "series" ? "season" : "movie"}${q.limit === 1 ? "" : "s"}`;
  return `${q.used} of ${q.limit} ${unit} used${periodText(q.days)}`;
}

export function askedAgo(iso: string | undefined, now = Date.now()): string | null {
  const at = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(at)) return null;
  const minutes = Math.floor(Math.max(0, now - at) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "Yesterday" : `${days} days ago`;
}

/** For the person who asked: how long ago on the same day (in the browser's time zone), later the date. */
export function youAsked(r: { asked: string; askedAt?: string }, now = Date.now()): string | null {
  if (r.askedAt && new Date(r.askedAt).toDateString() === new Date(now).toDateString()) return `You asked ${askedAgo(r.askedAt, now)}.`;
  return r.asked ? `You asked on ${r.asked}.` : null;
}

export function inboxHeadline(data: WaitingList | null, openReports = 0): string {
  if (!data) return "Waiting";
  if (data.off) return "Requests aren’t set up.";
  if (!data.ok && data.items.length === 0) return "The requests can’t be read right now.";
  if (data.items.length === 0 && openReports > 0) return openReports === 1 ? "One problem was reported." : "Friends are waiting.";
  if (data.items.length === 0) return "Nobody is waiting.";
  return data.items.length === 1 && openReports === 0 ? "One request is waiting." : "Friends are waiting.";
}
