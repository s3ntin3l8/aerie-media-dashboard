// The address of "Find smaller ones": the tab "Optimize files" with one
// movie or one season to look for (`find=movie:<tmdbId>` or
// `find=series:<tvdbId>:<season>`). Client-safe.
export type FindTarget = { kind: "movie"; tmdbId: number } | { kind: "series"; tvdbId: number; season: number };

export function findHref(target: FindTarget): string {
  const find = target.kind === "movie" ? `movie:${target.tmdbId}` : `series:${target.tvdbId}:${target.season}`;
  return `/library/space?tab=optimize&find=${find}`;
}
