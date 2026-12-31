// ============================================================
// AERIE — earlier requests: types and texts (client-safe)
// Filled by lib/media/earlier.ts.
// ============================================================
import { formatDay } from "@/lib/days";
import type { MediaKind } from "@/lib/types";

/** How a request ended; "approved" is one that is not here yet. */
export type EarlierState = "here" | "partial" | "approved" | "declined" | "removed";

export interface EarlierRequest {
  /** `os-<n>`, what the request actions take. */
  id: string;
  title: string;
  kind: MediaKind;
  year: number;
  art?: string;
  tmdbId?: number;
  tvdbId?: number;
  seasons?: number[];
  askedAt?: string;
  state: EarlierState;
  /** Why it was declined. */
  reason?: string;
  /** Who asked and who decided: only in everyone's list, and never an e-mail address. */
  askedBy?: string;
  decidedBy?: string;
}

export interface EarlierList {
  items: EarlierRequest[];
  /** false when the requests could not be read, so an empty list says nothing. */
  ok: boolean;
  /** false when no request account belongs to this person. */
  linked: boolean;
  /** Where to read on; absent at the end. */
  next?: number;
  /** How many of the requests Overseerr no longer has are listed so far; sent back with `next`. */
  nextRemoved?: number;
  /** Who can be filtered by: with the first page of everyone's list. */
  people?: { id: number; name: string }[];
}

export interface EarlierQuery {
  /** Everyone's decided requests; the route lets only approvers ask. */
  everyone: boolean;
  person?: number;
  title?: string;
  from?: number;
  removedFrom?: number;
}

export const MAX_TITLE_FILTER = 100;

export const EARLIER_STATE_TEXT: Record<EarlierState, string> = {
  here: "Here",
  partial: "Partly here",
  approved: "Approved, not here yet",
  declined: "Declined",
  removed: "Removed since",
};

export function askedOn(iso: string | undefined): string | null {
  const at = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(at) ? null : formatDay(at, { day: "numeric", month: "long", year: "numeric" });
}
