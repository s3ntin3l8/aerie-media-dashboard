// ============================================================
// AERIE — replacing a file with a hand-picked release (client-safe)
// The states of a row in `replacements`, and what it stores as JSON.
// ============================================================
import type { FileFacts, LanguageWarning } from "./fileFactTypes";

/**
 * `downloading`: grabbed, or about to be (then without a download id). `importing`: the import was
 * sent, or is about to be. `attention`: a person has to look, `reason` says why.
 */
export const REPLACEMENT_STATES = ["downloading", "importing", "done", "failed", "attention"] as const;
export type ReplacementFileState = (typeof REPLACEMENT_STATES)[number];

/** `release`: a grabbed release. `restore`: an old file brought back from the recycle bin. */
export type ReplacementSource = "release" | "restore";

/** One file as it was before it was replaced. Server only: `binPath` never leaves the server or reaches the log. */
export interface ReplacedFile {
  /** Radarr's or Sonarr's file id. */
  fileId: number;
  /** Sonarr's ids of the episodes in it; empty for a movie. */
  episodeIds: number[];
  /** The file's name without its folder. */
  name: string;
  sizeBytes: number;
  facts: FileFacts;
  score?: number;
  /** Where it is in the recycle bin, once it was found there for certain. */
  binPath?: string;
  /** The recycle bin's folder when it was found. */
  binRoot?: string;
  /** It was there, and isn't any more. */
  binGone?: boolean;
}

/** What was monitored before, so that exactly that can be put back. */
export interface MonitoredBefore {
  /** The movie, or the season. */
  title: boolean;
  /** Series only: the ids of the episodes that were monitored. */
  episodeIds: number[];
  /** Series only: the ids of all episodes this is about, so that the others can be turned off again. */
  allEpisodeIds?: number[];
  /**
   * Series only: the season had episodes without a file, so its own switch was left alone and only
   * the episodes whose files are replaced were turned off.
   */
  seasonLeft?: boolean;
  /** Episodes the download also brought although they had no file, turned off after the import. */
  broughtOff?: number[];
  /** Turning those off didn't work: the job tries again. */
  broughtPending?: boolean;
  /**
   * Bringing an old version back: what to put back when that fails, where the rest of this says
   * what "Allow upgrades again" goes back to.
   */
  onFailure?: MonitoredBefore;
}

// ── What the browser sends and gets ─────────────────────────

export interface StartReplacementInput {
  searchId: string;
  index: number;
  /** Needed without a recycle bin: the person knows the old file can't be brought back. */
  confirmNoBin?: boolean;
  /** The language warnings the person has seen, as the server sent them. */
  confirmLanguages?: LanguageWarning;
}

export type ReplacementResult =
  | { ok: true; message: string }
  | {
      ok: false;
      message: string;
      /** The search results are gone: search again. */
      searchAgain?: boolean;
      /** Ask the person and send again with `confirmNoBin`: there is no recycle bin, or it couldn't be read. */
      confirm?: "none" | "unknown";
      /** Ask the person and send again as `confirmLanguages`. */
      languages?: LanguageWarning;
    };

/** A replacement as `GET /api/library/replacements` shows it. No path, download id or command id. */
export interface ReplacementView {
  id: number;
  source: ReplacementSource;
  kind: "movie" | "series";
  /** The TMDB id of a movie, the TVDB id of a series. */
  externalId: number;
  title: string;
  season: number | null;
  /** Episode numbers, when it isn't the whole season. */
  episodes: number[] | null;
  poster?: string;
  state: ReplacementFileState;
  reason: string | null;
  /** "Keep this version": nothing may replace what came. */
  keep: boolean;
  /** e.g. "4K, Dolby Vision, Dolby TrueHD Atmos" */
  oldText: string;
  /** What came; until then, what the release's name says. */
  newText: string;
  oldNames: string[];
  oldSizeBytes: number;
  newSizeBytes: number;
  score: number | null;
  /** Where the old file is, once a new one came: in the recycle bin, gone, or that can't be said. */
  oldFile: "bin" | "gone" | "unknown" | null;
  may: { retryImport: boolean; allowUpgrades: boolean; restore: boolean };
  createdAt: string;
  finishedAt: string | null;
}

export interface ReplacementList {
  items: ReplacementView[];
}
