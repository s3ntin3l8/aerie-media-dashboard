// ============================================================
// AERIE — genres (client-safe, pure)
// Radarr, Sonarr and Overseerr spell some genres differently, and
// join others into one name. Here they become one set of names and
// keys; a key is what `/library?genre=` takes.
// ============================================================

export interface Genre {
  key: string;
  name: string;
}

export interface GenreCount extends Genre {
  /** Titles of it. */
  count: number;
}

/** Spellings that are another genre's, and names that stand for two. By their own key. */
const SPELLINGS = new Map<string, string[]>(Object.entries({
  "science-fiction": ["Sci-Fi"],
  "sci-fi": ["Sci-Fi"],
  scifi: ["Sci-Fi"],
  "sci-fi-fantasy": ["Sci-Fi", "Fantasy"],
  "science-fiction-fantasy": ["Sci-Fi", "Fantasy"],
  "action-adventure": ["Action", "Adventure"],
  "war-politics": ["War", "Politics"],
}));

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");

/** The genres behind the names a service gives a title: each once. */
export function genresOf(names: readonly string[] | undefined): Genre[] {
  const found = new Map<string, Genre>();
  for (const raw of names ?? []) {
    for (const name of SPELLINGS.get(slug(raw)) ?? [raw.trim()]) {
      const key = slug(name);
      if (key && !found.has(key)) found.set(key, { key, name });
    }
  }
  return [...found.values()];
}

/** The key of a `?genre=` as typed: "Science Fiction" is "sci-fi". What has no key stays as it is. */
export function genreKey(asked: string): string {
  const key = slug(asked);
  const names = SPELLINGS.get(key);
  if (names?.length === 1) return slug(names[0]);
  return key || asked.trim();
}

/** A name for a key that no title in sight has: "film-noir" → "Film Noir". */
export const genreLabel = (key: string): string =>
  SPELLINGS.get(key)?.[0] ?? key.split("-").filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

export const genreHref = (key: string): string => `/library?genre=${encodeURIComponent(key)}`;

/** The genres of these titles, the most frequent first. */
export function countGenres(entries: readonly { genres: readonly Genre[] }[]): GenreCount[] {
  const counts = new Map<string, GenreCount>();
  for (const entry of entries) {
    for (const genre of entry.genres) {
      const known = counts.get(genre.key);
      if (known) known.count++;
      else counts.set(genre.key, { ...genre, count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "en"));
}
