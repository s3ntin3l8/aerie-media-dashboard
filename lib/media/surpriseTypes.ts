// ============================================================
// AERIE — "Surprise me": what the route answers (client-safe)
// ============================================================

export type SurpriseKind = "movie" | "series";

/** How many already shown titles the browser may name as ones to skip. */
export const SKIP_MAX = 200;

export interface SurpriseTitle {
  /** only good for asking to skip it */
  id: string;
  kind: SurpriseKind;
  title: string;
  year?: number;
  /** minutes; of one episode for a series */
  runtime?: number;
  overview?: string;
  art?: string;
  backdrop?: string;
  /** for the link to its page: a movie's TMDB id, a series' TVDB id */
  tmdbId?: number;
  tvdbId?: number;
  /** where to watch it: at least one is there */
  plexUrl?: string;
  jellyfinItemId?: string;
}

export type Surprise =
  | {
      status: "ok";
      title: SurpriseTitle;
      /** true only when this person's history was read, so it may be said */
      unwatched: boolean;
      /** every title had been shown, so the round began again */
      restarted: boolean;
    }
  | { status: "none" }
  /** No account of theirs is known on any of `servers`: the ones they may see, perhaps none. */
  | { status: "no-account"; servers: ("plex" | "jellyfin")[] }
  | { status: "unavailable" };
