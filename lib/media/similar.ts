// ============================================================
// AERIE — titles that go with one (server-only)
// For "More like this" and "Because you watched". From Seerr, so
// some of them may not be here yet. Nobody's history is read here.
// ============================================================
import "server-only";
import { overseerrRecommendations } from "@/lib/integrations/clients";
import type { DiscoverItem, MediaKind } from "@/lib/types";

export const SIMILAR_MAX = 12;

/** Seerr's recommendations for a title, never the title itself. Throws when they can't be read. */
export async function similarTitles(kind: MediaKind, tmdbId: number): Promise<DiscoverItem[]> {
  const found = await overseerrRecommendations(kind, tmdbId);
  const seen = new Set([`${kind}:${tmdbId}`]);
  return found.filter((t) => {
    const key = `${t.kind}:${t.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
