// ============================================================
// AERIE — "Leaving soon" and "Please keep" (client-safe, pure)
// The answer of GET /api/library/leaving, the results of the
// actions, and the words the pages use.
// ============================================================
import type { LibraryKind } from "./libraryTypes";

export const LEAVING_DAYS = 14;
/** How many titles one person can protect at a time. */
export const KEEP_LIMIT = 10;
export const KEEP_MONTHS = 12;

/** A title on the list. No size, service, path, or who marked it: everyone with `library` read gets this. */
export interface LeavingItem {
  kind: LibraryKind;
  /** TMDB id of a movie, TVDB id of a series. */
  externalId: number;
  /** TMDB id of a series too, for its page. */
  tmdbId?: number;
  title: string;
  year?: number;
  poster?: string;
  until: string;
  /** Only on the person's own list: when they first asked for it. */
  askedAt?: string;
}

export interface LeavingList {
  items: LeavingItem[];
  /** How many more titles this person can protect; missing when they may not protect any. */
  keepLeft?: number;
}

export type KeepResult = { ok: true; until: string; left: number } | { ok: false; message: string };

export interface MarkOutcome {
  kind: LibraryKind;
  externalId: number;
  status: "marked" | "skipped" | "failed";
  message?: string;
}

export type MarkResult = { ok: true; results: MarkOutcome[] } | { ok: false; message: string };

export type UnmarkResult = { ok: true } | { ok: false; message: string };

export const sameTitle = (a: { kind: LibraryKind; externalId: number }, b: { kind: LibraryKind; externalId: number }) =>
  a.kind === b.kind && a.externalId === b.externalId;

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
const fullDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const dayText = (iso: string) => day.format(new Date(iso));
export const fullDayText = (iso: string) => fullDay.format(new Date(iso));

export const couldLeaveText = (until: string) => `Could leave after ${dayText(until)}`;
export const keptText = (until: string) => `It stays until at least ${fullDayText(until)}.`;
export const keepLeftText = (left: number) =>
  left === 0 ? `You are keeping ${KEEP_LIMIT} titles, which is all you can.` : `You can keep ${left} more ${left === 1 ? "title" : "titles"}.`;
