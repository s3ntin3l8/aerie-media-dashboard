// ============================================================
// AERIE — what one person finished (server-only)
// From Tautulli or Jellyfin, always with the person's own account
// from ./watchAccounts.ts, which is also in every cache key.
// A failed read throws: a part of the history is not the history.
// ============================================================
import "server-only";
import { cached } from "@/lib/integrations/clients/cache";
import { jellyfinItems, tautulliCommand, type JellyfinLibraryItem } from "@/lib/integrations/clients/surprise";
import { nameOf, unescaped } from "@/lib/media/watchHistory";
import type { KnownAccount } from "@/lib/media/watchAccounts";
import type { LibraryKind } from "@/lib/media/libraryTypes";
import type { DiscoverItem } from "@/lib/types";

const HISTORY_MAX = 10_000;
const HISTORY_TTL = 5 * 60 * 1000;
const DETAIL_TTL = 60 * 60 * 1000;
/** A movie counts from this share on. */
const ENOUGH = 75;

export interface NamedTitle {
  title: string;
  year?: number;
}

export interface Finished {
  kind: LibraryKind;
  /** the server's own id: the movie's, or the series' */
  key: string;
  /** when it was last played, in ms */
  at: number;
  /** its name and year as the server has them; null when it has none any more */
  named(): Promise<NamedTitle | null>;
}

export interface FinishedHistory {
  /** newest first, each title once */
  titles: Finished[];
  /** whether this person has watched a title that Seerr names */
  watched(item: Pick<DiscoverItem, "kind" | "id" | "title" | "year">): boolean;
}

interface Seen {
  kind: LibraryKind;
  name: string;
  year?: number;
  tmdbId?: number;
}

function watchedBy(seen: Seen[]): FinishedHistory["watched"] {
  const series = new Set<string>();
  const movies = new Map<string, (number | undefined)[]>();
  const ids = new Set<number>();
  for (const s of seen) {
    if (s.kind === "series") series.add(s.name);
    else {
      movies.set(s.name, [...(movies.get(s.name) ?? []), s.year]);
      if (s.tmdbId) ids.add(s.tmdbId);
    }
  }
  return (item) => {
    const name = nameOf(item.title);
    // An episode's year is not its series', so a series goes by its name alone.
    if (item.kind === "series") return series.has(name);
    // Release years differ by one between sources.
    return ids.has(Number(item.id)) || (movies.get(name) ?? []).some((y) => !y || !item.year || Math.abs(y - item.year) <= 1);
  };
}

const newestFirst = (titles: Finished[]) => {
  const keys = new Set<string>();
  return titles
    .sort((a, b) => b.at - a.at)
    .filter((t) => {
      const key = `${t.kind}:${t.key}`;
      if (keys.has(key)) return false;
      keys.add(key);
      return true;
    });
};

// ── Plex, through Tautulli ──────────────────────────────────

interface PlayRow {
  rating_key?: number | string;
  grandparent_rating_key?: number | string;
  title?: string;
  grandparent_title?: string;
  year?: number | string;
  watched_status?: number;
  percent_complete?: number;
  date?: number;
}

const plays = (account: string, type: "movie" | "episode") =>
  cached(
    `because:tautulli:history:${account}:${type}`,
    HISTORY_TTL,
    async () => {
      const data = await tautulliCommand<{ data?: PlayRow[] }>("get_history", {
        user_id: account,
        media_type: type,
        length: HISTORY_MAX,
        order_column: "date",
        order_dir: "desc",
      });
      if (!Array.isArray(data.data)) throw new Error("no list of plays");
      return data.data;
    },
    { stale: false },
  );

async function plexNamed(key: string): Promise<NamedTitle | null> {
  // A title that has left Plex has no details: the next one is tried.
  const m = await cached(`because:tautulli:meta:${key}`, DETAIL_TTL, () => tautulliCommand<{ title?: string; year?: number | string }>("get_metadata", { rating_key: key })).catch(() => null);
  return m?.title ? { title: unescaped(m.title), year: Number(m.year) || undefined } : null;
}

async function plexHistory(account: string): Promise<FinishedHistory> {
  const [movies, episodes] = await Promise.all([plays(account, "movie"), plays(account, "episode")]);
  const finishedMovies = movies.filter((r) => (r.watched_status ?? 0) >= 1 || (r.percent_complete ?? (r.watched_status ?? 0) * 100) >= ENOUGH);
  const entry = (kind: LibraryKind, key: number | string | undefined, at: number | undefined): Finished[] =>
    key ? [{ kind, key: String(key), at: (at ?? 0) * 1000, named: () => plexNamed(String(key)) }] : [];
  return {
    titles: newestFirst([
      ...finishedMovies.flatMap((r) => entry("movie", r.rating_key, r.date)),
      ...episodes.flatMap((r) => entry("series", r.grandparent_rating_key, r.date)),
    ]),
    watched: watchedBy([
      ...finishedMovies.map((r): Seen => ({ kind: "movie", name: nameOf(r.title), year: Number(r.year) || undefined })),
      ...episodes.map((r): Seen => ({ kind: "series", name: nameOf(r.grandparent_title) })),
    ]),
  };
}

// ── Jellyfin ────────────────────────────────────────────────

/** Every read names the account, so Jellyfin itself leaves out what it may not see. */
const jellyfinPlays = (account: string) =>
  cached(
    `because:jellyfin:history:${account}`,
    HISTORY_TTL,
    async () => {
      const read = async (params: Record<string, string | number>) => {
        const data = await jellyfinItems({ userId: account, Recursive: "true", SortBy: "DatePlayed", SortOrder: "Descending", Fields: "ProviderIds", ...params });
        if (!Array.isArray(data.Items)) throw new Error("no list of plays");
        return data.Items;
      };
      const [played, started] = await Promise.all([
        read({ Filters: "IsPlayed", IncludeItemTypes: "Movie,Episode", Limit: HISTORY_MAX }),
        // Stopped before the end: not "played" there. A movie may be watched all the same, and any
        // episode played says so of its series, as a play in Tautulli's history does.
        read({ Filters: "IsResumable", IncludeItemTypes: "Movie,Episode", Limit: HISTORY_MAX }),
      ]);
      return [...played, ...started.filter((i) => i.Type === "Episode" || (i.UserData?.PlayedPercentage ?? 0) >= ENOUGH)];
    },
    { stale: false },
  );

const playedAt = (i: JellyfinLibraryItem) => Date.parse(i.UserData?.LastPlayedDate ?? "") || 0;

async function jellyfinHistory(account: string): Promise<FinishedHistory> {
  const items = await jellyfinPlays(account);
  const seriesNamed = async (id: string): Promise<NamedTitle | null> => {
    const show = (await jellyfinItems({ userId: account, Ids: id })).Items?.[0];
    return show?.Name ? { title: show.Name, year: show.ProductionYear } : null;
  };
  return {
    titles: newestFirst(
      items.flatMap((i): Finished[] => {
        if (i.Type === "Episode") return i.SeriesId ? [{ kind: "series", key: i.SeriesId, at: playedAt(i), named: () => seriesNamed(i.SeriesId!) }] : [];
        const named = i.Name ? { title: i.Name, year: i.ProductionYear } : null;
        return [{ kind: "movie", key: i.Id, at: playedAt(i), named: async () => named }];
      }),
    ),
    watched: watchedBy(
      items.map((i): Seen =>
        i.Type === "Episode"
          ? { kind: "series", name: nameOf(i.SeriesName) }
          : { kind: "movie", name: nameOf(i.Name), year: i.ProductionYear, tmdbId: Number(i.ProviderIds?.Tmdb) || undefined },
      ),
    ),
  };
}

/** What these accounts of one person finished, as one history. */
export async function finishedHistory(accounts: KnownAccount[]): Promise<FinishedHistory> {
  const histories = await Promise.all(accounts.map((a) => (a.server === "plex" ? plexHistory : jellyfinHistory)(a.accountId)));
  return {
    titles: histories.flatMap((h) => h.titles).sort((a, b) => b.at - a.at),
    watched: (item) => histories.some((h) => h.watched(item)),
  };
}
