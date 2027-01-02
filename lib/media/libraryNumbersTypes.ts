// ============================================================
// AERIE — the library in numbers, as the browser gets it (client-safe, pure)
// The answers of GET /api/library/numbers and …/numbers/space.
// ============================================================
import type { GenreCount } from "@/lib/media/genres";
import type { LibraryKind } from "@/lib/media/libraryTypes";
import type { PeopleProblem } from "@/lib/media/spaceTypes";

export interface Bar {
  label: string;
  count: number;
}

export interface LibraryNumbers {
  /** The kinds whose service is set up; none: there is nothing to count. */
  configured: LibraryKind[];
  /** Set up, but can't be read: nothing of it is counted. */
  unread: LibraryKind[];
  // A figure whose service can't be read or isn't set up is absent, never 0.
  movies?: number;
  series?: number;
  episodes?: number;
  /** To watch everything here; only when every set-up service was read. */
  minutes?: number;
  /** The six most common, of every title in the library. */
  genres: GenreCount[];
  /** Movies here by picture; absent without Radarr. */
  quality?: { bars: Bar[]; unknown: number };
  /** Every title in the library by year of release, oldest first. */
  decades: Bar[];
  /** Titles added in each of the last twelve months, oldest first; `month` is "2026-01". */
  added: { month: string; count: number }[];
}

export interface OwnSpace {
  sizeBytes: number;
  titles: number;
  /** Not watched for 12 months; absent without a viewing history, or when there is none such. */
  quietBytes?: number;
  unread: LibraryKind[];
}

export interface KindSpace {
  sizeBytes: number;
  /** Per movie, or per episode; absent without one here. */
  averageBytes?: number;
}

export interface WholeSpace {
  movie?: KindSpace;
  series?: KindSpace;
  unread: LibraryKind[];
}

export interface PersonSpace {
  key: string;
  name: string;
  you: boolean;
  sizeBytes: number;
}

export interface PeopleSpaceBars {
  people: PersonSpace[];
  problem?: PeopleProblem;
  unread: LibraryKind[];
}

/** Each part only for those who may see it. */
export interface NumbersSpace {
  own?: OwnSpace;
  whole?: WholeSpace;
  people?: PeopleSpaceBars;
}

const HOUR = 60;
const DAY = 24 * HOUR;

/** "391 days", below two days "31 hours"; null for nothing to say. */
export function watchTimeText(minutes: number | undefined): string | null {
  if (!minutes || minutes <= 0) return null;
  if (minutes >= 2 * DAY) return `${Math.round(minutes / DAY).toLocaleString("en-US")} days`;
  const hours = Math.max(1, Math.round(minutes / HOUR));
  return `${hours} ${hours === 1 ? "hour" : "hours"}`;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-01" → "January 2026". */
export function monthText(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return `${MONTHS[m - 1]} ${year}`;
}
