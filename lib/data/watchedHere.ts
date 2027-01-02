// ============================================================
// AERIE — "Watched here this week": what more than one person watched
// Only titles, never who or how many: with a single viewer a friend
// could tell what that person watches, so those are left out.
// ============================================================
import { plain } from "@/lib/searchView";

export interface WatchedItem {
  id: string;
  title: string;
  kind: "movie" | "series";
  year?: number;
  art?: string;
  /** Movies: the library's TMDB id. */
  tmdbId?: number;
  /** Series: the library's TVDB id. */
  tvdbId?: number;
}

export const WATCHED_MIN_PEOPLE = 2;
export const WATCHED_LIMIT = 12;

/** A title as the media server counted it. */
export interface WatchedCount {
  title: string;
  kind: "movie" | "series";
  year?: number;
  art?: string;
  usersWatched: number;
}

export interface WatchedLibrary {
  titles: { title: string; originalTitle?: string; year?: number; tmdbId?: number; tvdbId?: number }[];
  /** False: the library couldn't be read, so a title that isn't in the list may still be there. */
  ok: boolean;
}

/** The titles at least two people watched, most people first. */
export const sharedTitles = <T extends WatchedCount>(rows: T[]): T[] =>
  rows.filter((r) => r.usersWatched >= WATCHED_MIN_PEOPLE).sort((a, b) => b.usersWatched - a.usersWatched);

const name = (title: string) => {
  const bare = title.replace(/\s*\(\d{4}\)\s*$/, "");
  return plain(bare) || bare.toLowerCase();
};

/** The library's titles this row may mean. */
export function libraryMatches<T extends WatchedLibrary["titles"][number]>(row: Pick<WatchedCount, "title" | "kind" | "year">, titles: T[]): T[] {
  const wanted = name(row.title);
  const named = titles.filter((t) => name(t.title) === wanted || (t.originalTitle && name(t.originalTitle) === wanted));
  const { year } = row;
  if (!year) return named;
  const exact = named.filter((t) => t.year === year);
  if (exact.length > 0) return exact;
  // Release years differ by one between sources; a series may be counted under a later season's year.
  return named.filter((t) => !t.year || (row.kind === "series" ? t.year <= year + 1 : Math.abs(t.year - year) <= 1));
}

/**
 * What is sent: each row with the library's id. A row that fits several titles (or a library that
 * can't be read) stays without one; a row the library has nothing for is left out.
 */
export function watchedItems(rows: WatchedCount[], library: Partial<Record<WatchedCount["kind"], WatchedLibrary>>): WatchedItem[] {
  return sharedTitles(rows)
    .flatMap((row, i): WatchedItem[] => {
      const { titles, ok } = library[row.kind] ?? { titles: [], ok: false };
      const found = libraryMatches(row, titles);
      if (found.length === 0 && ok) return [];
      const match = found.length === 1 ? found[0] : undefined;
      const year = match?.year ?? row.year;
      return [{
        id: `${row.kind}-${i}`,
        title: row.title,
        kind: row.kind,
        ...(year ? { year } : {}),
        ...(row.art ? { art: row.art } : {}),
        ...(row.kind === "movie" && match?.tmdbId ? { tmdbId: match.tmdbId } : {}),
        ...(row.kind === "series" && match?.tvdbId ? { tvdbId: match.tvdbId } : {}),
      }];
    })
    .slice(0, WATCHED_LIMIT);
}
