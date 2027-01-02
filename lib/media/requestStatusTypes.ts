// ============================================================
// AERIE — where a request stands: types and texts (client-safe)
// Filled by lib/media/requestStatus.ts. The texts are what a
// friend reads, so they name no service, host or error.
// ============================================================
import { dayOf, formatDay } from "@/lib/days";
import type { MediaKind } from "@/lib/types";

export type RequestState =
  | "waiting"
  | "release"
  | "looking"
  | "hard"
  | "downloading"
  | "stuck"
  /** Approved, and nothing else can be said for certain: something could not be read. */
  | "approved"
  | "partial"
  | "ready"
  | "declined";

export interface SeasonProgress {
  season: number;
  have: number;
  total: number;
}

export interface MyRequest {
  /** `os-<n>`, what the request actions take. */
  id: string;
  title: string;
  kind: MediaKind;
  year: number;
  art?: string;
  overview?: string;
  tmdbId?: number;
  /** Series: the TVDB id, when known. */
  tvdbId?: number;
  seasons?: number[];
  /** When it was asked for, e.g. "14 Oct". */
  asked: string;
  /** The same as an ISO time, for "3 hours ago". */
  askedAt?: string;
  state: RequestState;
  /** The date it is released or first airs, with `release`. */
  releaseDay?: string;
  /** 0 to 100, with `downloading`. */
  pct?: number;
  etaSec?: number;
  /** Episodes of the requested seasons, when known. */
  episodes?: { have: number; total: number };
  seasonDetails?: SeasonProgress[];
  /** With `ready` and `partial`: in which picture (and for a movie sound) it is here. */
  quality?: string;
  /** Why it was declined. */
  reason?: string;
  /** Watch links of a media server the person may see. */
  plexUrl?: string;
  jellyfinItemId?: string;
}

export interface RequestAllowance {
  /** Requests left; absent when there is no limit. */
  movies?: number;
  seasons?: number;
  /** The rolling window of the limits. */
  days?: number;
}

export interface MyRequests {
  items: MyRequest[];
  /** false when the requests could not be read, so an empty list says nothing. */
  ok: boolean;
  /** false when no request account belongs to this person. */
  linked: boolean;
  left?: RequestAllowance;
}

export type RequestGroup = "ready" | "way" | "off";

export function requestGroup(state: RequestState): RequestGroup {
  if (state === "ready") return "ready";
  return state === "declined" ? "off" : "way";
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function timeLeft(sec: number): string {
  if (sec < 60) return "less than a minute";
  if (sec < 3600) return count(Math.round(sec / 60), "minute");
  if (sec < 2 * 86_400) return count(Math.round(sec / 3600), "hour");
  return count(Math.round(sec / 86_400), "day");
}

export function requestStateText(r: Pick<MyRequest, "state" | "kind" | "releaseDay" | "etaSec" | "episodes">): string {
  switch (r.state) {
    case "waiting":
      return "Waiting for an OK";
    case "release": {
      // A movie's release is a calendar date, an air time a moment.
      const day = r.releaseDay ? dayOf(r.releaseDay, { calendar: r.kind === "movie" }) : null;
      return day == null ? "Waiting for release" : `Waiting for release, ${formatDay(day, { day: "numeric", month: "long" })}`;
    }
    case "looking":
      return "Looking for it";
    case "hard":
      return "Hard to find. We keep looking.";
    case "downloading":
      return r.etaSec ? `Downloading, ${timeLeft(r.etaSec)} left` : "Downloading";
    case "stuck":
      return "Taking longer than expected";
    case "approved":
      return "Approved";
    case "partial":
      return r.episodes ? `${r.episodes.have} of ${r.episodes.total} episodes ready` : "Some episodes ready";
    case "ready":
      return "Ready to watch";
    case "declined":
      return "Not this time";
  }
}

export function requestKindText(r: Pick<MyRequest, "kind" | "year" | "seasons">): string {
  if (r.kind !== "series") return r.year ? `Movie, ${r.year}` : "Movie";
  if (!r.seasons?.length) return "Series";
  if (r.seasons.length === 1) return `Season ${r.seasons[0]}`;
  return r.seasons.length === 2 ? `Seasons ${r.seasons.join(" and ")}` : `${r.seasons.length} seasons`;
}
