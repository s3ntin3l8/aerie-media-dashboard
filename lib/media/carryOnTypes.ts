// ============================================================
// AERIE — "Carry on watching": what the route answers (client-safe)
// ============================================================

/** At most this many are sent. */
export const CARRY_ON_MAX = 6;

export interface CarryOnItem {
  /** only tells the rows apart */
  id: string;
  kind: "movie" | "series";
  /** the movie's or the series' name */
  title: string;
  /** of a movie */
  year?: number;
  /** of a series: the episode it was stopped in */
  season?: number;
  episode?: number;
  /** for the link to its page: a movie's TMDB id, a series' TVDB id */
  tmdbId?: number;
  tvdbId?: number;
  art?: string;
  /** how far it got, 0 to 100 */
  percent: number;
  minutesLeft: number;
  /** where it was stopped: exactly one of the two */
  plexUrl?: string;
  jellyfinItemId?: string;
}
