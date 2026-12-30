// ============================================================
// AERIE — releases judged against the files they would replace
// (client-safe). What `GET /api/media/releases?check=1` adds.
// ============================================================
import type { FileFacts, ReplacementCheck } from "./fileFactTypes";
import type { ReleaseSearch } from "./releaseTypes";

/** One release of the search, by the server's judgement. `index` names it in `releases`. */
export interface CheckedRelease extends ReplacementCheck {
  index: number;
  /** e.g. "4K WEB-DL, Dolby Vision, Dolby Digital+ Atmos" */
  text: string;
  /** What the current files take up, less what this one does. */
  savedBytes: number;
  /** What it has and the current files don't. */
  gains: ("Dolby Vision" | "Atmos")[];
}

/** The title and what is there now, read by the server. */
export interface ReplaceAbout {
  title: string;
  year?: number;
  poster?: string;
  /** All current files together. */
  sizeBytes: number;
  /** When all of them have the same. */
  score?: number;
  facts: FileFacts;
  /** Whether replaced files are kept; null when that can't be read. */
  recycleBin: boolean | null;
  /** How long, when the setting says so. 0: until someone empties it. */
  binDays?: number;
}

/** `about` comes with every answer it can be read for, `checks` once the search is done. */
export type CheckedSearch = ReleaseSearch & { about?: ReplaceAbout; checks?: CheckedRelease[] };
