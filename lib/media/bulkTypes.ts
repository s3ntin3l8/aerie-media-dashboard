// Changing several titles of the library at once: what goes over the wire (client-safe).

/** For movies and series together. */
export const MAX_BULK = 500;
/** A search of more titles than this is asked about first. */
export const SEARCH_CONFIRM_ABOVE = 20;

export type BulkChange =
  | { action: "monitor" | "unmonitor" }
  | { action: "profile"; profileId: number }
  | { action: "search"; confirmed?: boolean };

/** Movies are TMDB ids and series TVDB ids, in two lists that never mix. */
export interface BulkRequest {
  movies: number[];
  series: number[];
  change: BulkChange;
}

export type BulkResult =
  /** Nothing was sent. `confirm`: it needs to be asked about first. */
  | { ok: false; message: string; confirm?: true }
  | {
      ok: true;
      /** One or more sentences for each service. */
      lines: string[];
      /** What wasn't done, or may not have been: it stays selected. */
      undone: { movies: number[]; series: number[] };
    };
