// ============================================================
// AERIE — the address of a title's page (client-safe)
// Movies go by their TMDB id, series by their TVDB id. Without a
// usable id there is no page, and nothing should link to one.
// ============================================================
import type { MediaKind } from "@/lib/types";

const isId = (id: number | undefined): id is number => Number.isInteger(id) && (id as number) > 0;

export function titleHref(title: { kind: MediaKind; tmdbId?: number; tvdbId?: number }): string | undefined {
  if (title.kind === "movie") return isId(title.tmdbId) ? `/library/movie/${title.tmdbId}` : undefined;
  if (title.kind === "series") return isId(title.tvdbId) ? `/library/series/${title.tvdbId}` : undefined;
  return undefined;
}
