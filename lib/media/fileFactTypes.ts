// ============================================================
// AERIE — what is known of a file or a release (client-safe)
// The same facts for both, so they can be compared. "unknown" is a
// value of its own: it is never the same as "no".
// ============================================================

export type Known<T> = T | "unknown";

export type ObjectSound = "lossless" | "lossy" | "none";

export interface FileFacts {
  /** e.g. "2160p" */
  resolution: Known<string>;
  dolbyVision: Known<boolean>;
  /** An HDR10 picture, alone or as the fallback of Dolby Vision. */
  hdr10: Known<boolean>;
  /** Atmos or DTS:X. */
  objectSound: Known<ObjectSound>;
  /** In words, e.g. "Dolby Digital+ Atmos". */
  sound: Known<string>;
  /** Language names, e.g. "English"; "unknown" when no track names one. */
  audioLanguages: Known<string[]>;
  /** Some tracks name no language. Missing: none, or not known. */
  unlabelledAudio?: true;
  sizeBytes: number;
  /** Average of the whole file, in bit/s. */
  bitrate: Known<number>;
}

/** What is worth a warning about the languages. It never refuses a release. */
export interface LanguageWarning {
  /** Languages of the current file that the release doesn't have. */
  lost: string[];
  /** The release names none. */
  releaseUnknown?: true;
  /** Not every current track names one, so they can't be fully compared. */
  currentUnlabelled?: true;
}

export interface ReplacementCheck {
  allowed: boolean;
  /** Why it isn't allowed, for people: "Would lose Atmos". */
  reasons: string[];
  /** Allowed, but worth knowing: "The release names no language". */
  warnings: string[];
  /** The language warnings among them as data; missing when there are none. */
  languages?: LanguageWarning;
}
