// The address of "Find smaller ones": the tab "Optimize files" with one
// movie or one season to look for (`find=movie:<tmdbId>` or
// `find=series:<tvdbId>:<season>`). Following it only searches. Client-safe.
export type FindTarget = { kind: "movie"; tmdbId: number } | { kind: "series"; tvdbId: number; season: number };

/** Also how the tab names a title in `?open=`. */
export function targetKey(target: FindTarget): string {
  return target.kind === "movie" ? `movie:${target.tmdbId}` : `series:${target.tvdbId}:${target.season}`;
}

export const findHref = (target: FindTarget) => `/library/space?tab=optimize&find=${targetKey(target)}`;

/** Null for anything but a movie or one season of a series. */
export function parseFind(value: string | null | undefined): FindTarget | null {
  const [, kind, id, season] = /^(movie|series):([1-9]\d{0,9})(?::(\d{1,4}))?$/.exec(value ?? "") ?? [];
  if (kind === "movie") return season === undefined ? { kind, tmdbId: Number(id) } : null;
  return kind === "series" && season !== undefined ? { kind, tvdbId: Number(id), season: Number(season) } : null;
}
