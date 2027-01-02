// ============================================================
// AERIE — looking around on Discover (client-safe, pure)
// ============================================================
import { dayOf, formatDay } from "@/lib/days";
import type { DiscoverItem, MediaKind } from "@/lib/types";

export interface Genre {
  /** Seerr's genre id; movies and series have their own. */
  id: number;
  kind: MediaKind;
  name: string;
  backdrop?: string;
}

export interface TitlePage {
  results: DiscoverItem[];
  page: number;
  totalPages: number;
}

/** As far as "Show more" goes. */
export const MAX_PAGE = 100;
export const SOON_SHOWN = 12;
export const GENRE_TILES = 6;

const releaseDay = (item: DiscoverItem) => (item.releaseDate ? dayOf(item.releaseDate, { calendar: true }) : null);

/** Those released on `today` or later, by date. One without a date is left out. */
export function outSoon(items: DiscoverItem[], today: number): DiscoverItem[] {
  return items
    .map((item) => ({ item, day: releaseDay(item) }))
    .filter((x): x is { item: DiscoverItem; day: number } => x.day != null && x.day >= today)
    .sort((a, b) => a.day - b.day || a.item.title.localeCompare(b.item.title))
    .map((x) => x.item);
}

/** "From 15 January" */
export function releaseLine(item: DiscoverItem): string {
  const day = releaseDay(item);
  return day == null ? "" : `From ${formatDay(day, { day: "numeric", month: "long" })}`;
}

export const genreHref = (genre: Pick<Genre, "kind" | "id">) => `/discover/genre/${genre.kind}/${genre.id}`;

/** Where switching to `kind` leads: the genre of the same name, else that kind's first. */
export function genreIn(genres: Genre[], kind: MediaKind, name: string | undefined): Genre | undefined {
  const list = genres.filter((g) => g.kind === kind);
  return list.find((g) => g.name === name) ?? list[0];
}
