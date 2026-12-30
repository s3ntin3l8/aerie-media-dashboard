// ============================================================
// AERIE — the large files, as the browser gets them (client-safe, pure)
// The answer of GET /api/library/large and the values its query takes.
// ============================================================
import type { CurrentFiles } from "./fileFacts";
import type { LibraryKind } from "./libraryTypes";

/** Movies over this size; series whose files average more than this per episode. */
export const DEFAULT_MIN_GB: Record<LibraryKind, number> = { movie: 40, series: 15 };
export const LARGE_PAGE_SIZE = 20;
export const LARGE_MAX_PAGE_SIZE = 50;

export interface LargeQuery {
  kind: LibraryKind;
  minGb: number;
  page: number;
  pageSize: number;
}

export interface LargeFile {
  facts: CurrentFiles;
  /** Radarr's or Sonarr's quality name, e.g. "Remux-2160p". For a season, only when all files share it. */
  quality?: string;
  score?: number;
}

export interface LargeSeason extends LargeFile {
  season: number;
  fileCount: number;
}

interface LargeTitle {
  title: string;
  year?: number;
  poster?: string;
  /** All its files together. */
  sizeBytes: number;
}

export type LargeItem =
  | (LargeTitle & { kind: "movie"; tmdbId: number; file: LargeFile })
  | (LargeTitle & {
      kind: "series";
      tvdbId: number;
      /** Per episode, over the whole series. */
      averageBytes: number;
      seasons: LargeSeason[];
      /** False when the files couldn't be read: there are no seasons then. */
      filesRead: boolean;
    });

/** What keeps a title off the list, and what has to be read for that. */
export type LeftOut = "playing" | "downloading" | "reported";

export interface LargePage {
  kind: LibraryKind;
  minGb: number;
  items: LargeItem[];
  /** Across all pages, without those left out. */
  total: number;
  page: number;
  pageSize: number;
  /** Large titles that aren't listed; each counts once. */
  leftOut: Record<LeftOut, number>;
  /** Couldn't be read, so titles it would have left out may be listed. */
  unread: LeftOut[];
  /** False when Radarr or Sonarr isn't set up, or switched off. */
  configured: boolean;
  /** False when it couldn't be read; the list is then empty. */
  ok: boolean;
}
