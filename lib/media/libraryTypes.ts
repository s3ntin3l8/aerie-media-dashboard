// ============================================================
// AERIE — the library as the browser gets it (client-safe, pure)
// The answer of GET /api/library and the values its query takes.
// ============================================================

import type { GenreCount } from "@/lib/media/genres";

export const LIBRARY_KINDS = ["movie", "series"] as const;
export type LibraryKind = (typeof LIBRARY_KINDS)[number];

export const LIBRARY_FILTERS = ["missing", "cutoff", "unmonitored"] as const;
export type LibraryFilter = (typeof LIBRARY_FILTERS)[number];

export const LIBRARY_SORTS = ["added", "title", "year", "size"] as const;
export type LibrarySort = (typeof LIBRARY_SORTS)[number];

export const LIBRARY_DIRS = ["asc", "desc"] as const;
export type LibraryDir = (typeof LIBRARY_DIRS)[number];

export const PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;

/** `unmonitored` is only said to people with `library` write; others see those titles as `missing`. */
export type LibraryEntryState = "complete" | "partial" | "missing" | "unreleased" | "unmonitored";

export interface LibraryEntry {
  kind: LibraryKind;
  /** "radarr" or "sonarr", or its alias for someone who may not see that service. */
  serviceId: string;
  /** Movies only. */
  tmdbId?: number;
  /** Series only. */
  tvdbId?: number;
  title: string;
  sortTitle: string;
  originalTitle?: string;
  year?: number;
  /** A small poster behind /api/artwork. */
  poster?: string;
  /** When the title was added to the library (ISO). */
  added?: string;
  /** The best resolution of its files, e.g. "2160p". A series has it once its files were read. */
  resolution?: string;
  state: LibraryEntryState;
  /** A partly-here series: the episodes here, of those aired and followed. */
  episodes?: { have: number; wanted: number };
  // The rest only with `library` write.
  sizeBytes?: number;
  monitored?: boolean;
  qualityProfile?: string;
  belowCutoff?: boolean;
}

/** How many titles of one kind each filter holds, within the chosen genre, whatever the search. */
export interface LibraryCounts {
  all: number;
  missing: number;
  /** Only with `library` write. */
  cutoff?: number;
  /** Only with `library` write. */
  unmonitored?: number;
}

export interface LibrarySource {
  id: string;
  kind: LibraryKind;
  /** The service's name, or "Movies" / "Series" for someone who may not see it. */
  name: string;
  /** False when the service couldn't be read; its titles may then be old or absent. */
  ok: boolean;
}

export interface LibraryPage {
  items: LibraryEntry[];
  /** Titles matching kind, search, genre and filter, across all pages. */
  total: number;
  page: number;
  pageSize: number;
  counts: Record<LibraryKind, LibraryCounts>;
  /** The genres of the chosen kind, most titles first, whatever the search, chip and genre. */
  genres: GenreCount[];
  /** One per configured service. */
  sources: LibrarySource[];
}

export interface LibraryQuery {
  /** Absent: movies and series together. */
  kind?: LibraryKind;
  q?: string;
  filter?: LibraryFilter;
  /** A genre's key (lib/media/genres.ts). One nothing has gives an empty list. */
  genre?: string;
  sort: LibrarySort;
  dir: LibraryDir;
  page: number;
  pageSize: number;
}
