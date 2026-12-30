// ============================================================
// AERIE — what a report's release search is for (client-safe)
// A movie, a season or one episode. A whole series can't be
// searched at once, so such a report has no target.
// ============================================================
import type { MonitorTarget } from "@/lib/media/monitorTypes";

export interface ReportedSubject {
  /** Anything but a movie counts as a series. */
  kind: string;
  tmdbId?: number;
  tvdbId?: number;
  season?: number;
  episode?: number;
}

export function releaseTarget({ kind, tmdbId, tvdbId, season, episode }: ReportedSubject): MonitorTarget | null {
  if (kind === "movie") return tmdbId ? { kind: "movie", tmdbId } : null;
  // Season 0 on a report means all of them.
  if (!tvdbId || !season) return null;
  return { kind: "series", tvdbId, season, ...(episode ? { episodes: [episode] } : {}) };
}

export function sameTarget(a: MonitorTarget, b: MonitorTarget): boolean {
  if (a.kind === "movie" || b.kind === "movie") return a.kind === "movie" && b.kind === "movie" && a.tmdbId === b.tmdbId;
  return a.tvdbId === b.tvdbId && a.season === b.season && (a.episodes ?? []).join() === (b.episodes ?? []).join();
}
