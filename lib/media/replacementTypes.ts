// ============================================================
// AERIE — replacing a file with a hand-picked release (client-safe)
// The states of a row in `replacements`, and what it stores as JSON.
// ============================================================
import type { FileFacts } from "./fileFactTypes";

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
}

/** What was monitored before, so that exactly that can be put back. */
export interface MonitoredBefore {
  /** The movie, or the season. */
  title: boolean;
  /** Series only: the ids of the episodes that were monitored. */
  episodeIds: number[];
}
