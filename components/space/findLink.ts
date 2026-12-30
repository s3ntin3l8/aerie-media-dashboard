// The address that opens a title on "Optimize files" and starts its search:
// `?find=movie:<tmdbId>` or `?find=series:<tvdbId>:<season>`. It never replaces anything.
import type { MonitorTarget } from "@/lib/media/monitorTypes";

export function targetKey(target: MonitorTarget): string {
  return target.kind === "movie" ? `movie:${target.tmdbId}` : `series:${target.tvdbId}:${target.season}`;
}

export const findLink = (target: MonitorTarget) => `/library/space?tab=optimize&find=${targetKey(target)}`;

/** Null for anything but a movie or one season of a series. */
export function parseFind(value: string | null | undefined): MonitorTarget | null {
  const [, kind, id, season] = /^(movie|series):([1-9]\d{0,9})(?::(\d{1,4}))?$/.exec(value ?? "") ?? [];
  if (kind === "movie") return season === undefined ? { kind, tmdbId: Number(id) } : null;
  return kind === "series" && season !== undefined ? { kind, tvdbId: Number(id), season: Number(season) } : null;
}
