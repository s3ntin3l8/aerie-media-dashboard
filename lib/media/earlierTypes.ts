// ============================================================
// AERIE — earlier requests: types and texts (client-safe)
// Filled by lib/media/earlier.ts.
// ============================================================
import { dayOf, formatDay } from "@/lib/days";
import type { MyRequest } from "@/lib/media/requestStatusTypes";
import type { MediaKind } from "@/lib/types";

/** What everyone's list can be narrowed to; without one it holds all. */
export const EARLIER_STATUSES = ["way", "ready", "declined"] as const;
export type EarlierStatus = (typeof EARLIER_STATUSES)[number];

export const earlierStatusOf = (value: unknown): EarlierStatus | undefined => EARLIER_STATUSES.find((s) => s === value);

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
  /** In everyone's list: the viewer asked for it. */
  mine?: boolean;
  /** In everyone's list: where it stands now; not for one that was removed. */
  standing?: Pick<MyRequest, "state" | "pct" | "releaseDay" | "episodes">;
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
  /** In everyone's list: a download or file list could not be read, so a status may be behind. */
  uncertain?: boolean;
  /** Who can be filtered by: with the first page of everyone's list. */
  people?: { id: number; name: string }[];
}

export interface EarlierQuery {
  /** Everyone's decided requests; the route lets only approvers ask. */
  everyone: boolean;
  person?: number;
  title?: string;
  status?: EarlierStatus;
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

/** Where one of everyone's requests stands. */
export function everyoneStateText({ state, kind, standing }: Pick<EarlierRequest, "state" | "kind" | "standing">): string {
  if (state === "removed" || !standing) return EARLIER_STATE_TEXT[state];
  const { pct, releaseDay, episodes } = standing;
  switch (standing.state) {
    case "waiting":
      return "Waiting for an OK";
    case "release": {
      const day = releaseDay ? dayOf(releaseDay, { calendar: kind === "movie" }) : null;
      return day == null ? "Not out yet" : `Comes out on ${formatDay(day, { day: "numeric", month: "long" })}`;
    }
    case "looking":
    case "hard":
      return "Still looking for it";
    case "downloading":
      return pct == null ? "On its way" : `On its way, ${pct}%`;
    case "stuck":
      return "Taking longer than expected";
    case "approved":
      return "Approved";
    case "partial":
      return episodes ? `${episodes.have} of ${episodes.total} episodes ready` : "Some episodes ready";
    case "ready":
      return "Ready";
    case "declined":
      return "Declined";
  }
}

export function askedOn(iso: string | undefined): string | null {
  const at = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(at) ? null : formatDay(at, { day: "numeric", month: "long", year: "numeric" });
}
