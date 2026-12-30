// ============================================================
// AERIE — releases found by hand (client-safe)
// No download address, magnet link, GUID or info hash: a release
// is named by the search it came from and its index.
// ============================================================

/** The server keeps at most this many of a search. */
export const MAX_RELEASES = 500;

export interface Release {
  index: number;
  title: string;
  indexer: string;
  protocol: "torrent" | "usenet" | "unknown";
  ageMinutes: number;
  size: number;
  /** Torrents only. */
  seeders?: number;
  quality: string;
  customFormats: string[];
  customFormatScore: number;
  languages: string[];
  rejected: boolean;
  rejections: string[];
}

/**
 * `GET /api/media/releases?kind=&id=[&season=&episode=]` starts a search. A search can take longer than a
 * reverse proxy waits, so while it says `searching`, ask again with `?searchId=`.
 */
export type ReleaseSearch =
  | { status: "searching"; searchId: string }
  | { status: "done"; searchId: string; service: string; releases: Release[] }
  | { status: "failed"; message: string }
  /** Too old, unknown, or somebody else's. */
  | { status: "expired"; message: string };

export interface GrabInput {
  searchId: string;
  index: number;
  /** Needed for a rejected release. */
  force?: boolean;
}

export type GrabResult =
  | { ok: true }
  | {
      ok: false;
      message: string;
      /** The results are gone: search again. */
      searchAgain?: boolean;
      /** Refused because the release is rejected and `force` wasn't given. */
      rejected?: boolean;
    };
