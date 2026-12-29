// ============================================================
// AERIE — "New here": a month of additions, one entry per title
// ============================================================
import type { RecentItem } from "@/lib/types";

export interface NewHereItem {
  id: string;
  title: string;
  kind: "movie" | "series";
  art?: string;
  /** Movies: the TMDB id, when the media server knows it. */
  tmdbId?: number;
  /** Series: the TVDB id, added by the route. */
  tvdbId?: number;
  /** ISO timestamp of the newest addition under this entry. */
  added: string;
  /** New episodes of a series; absent when the source only said that a season or show arrived. */
  episodes?: number;
}

export const NEW_DAYS = 30;
export const NEW_LIMIT = 18;

/** Newest first. Episodes of one series become one entry; music is left out. */
export function groupNewHere(items: RecentItem[], limit = NEW_LIMIT): NewHereItem[] {
  const groups = new Map<string, NewHereItem & { unknown: boolean }>();
  const sorted = [...items].sort((a, b) => Date.parse(b.added ?? "") - Date.parse(a.added ?? ""));
  for (const item of sorted) {
    if (item.kind === "track" || !item.added) continue;
    const key = item.kind === "series" ? `series:${item.title.toLowerCase()}` : `movie:${item.title.toLowerCase()}:${item.year}`;
    let group = groups.get(key);
    if (!group) {
      group = { id: item.id, title: item.title, kind: item.kind, art: item.art, added: item.added, unknown: false, ...(item.kind === "movie" && item.tmdbId ? { tmdbId: item.tmdbId } : {}) };
      groups.set(key, group);
    }
    if (item.kind !== "series") continue;
    if (item.grain === "episode") group.episodes = (group.episodes ?? 0) + 1;
    else group.unknown = true;
  }
  return [...groups.values()].slice(0, limit).map(({ unknown, episodes, ...g }) => ({ ...g, ...(episodes && !unknown ? { episodes } : {}) }));
}
