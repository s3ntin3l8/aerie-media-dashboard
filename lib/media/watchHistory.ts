// ============================================================
// AERIE — when the library's titles were last watched (server-only)
// From Tautulli's library lists, never one call per title. Those
// lists carry no TMDB or TVDB id, so a title is matched by name and
// year, and only when both sides have exactly one of that pair.
// Everything else is "unknown", not "never watched".
// The lists' "last played" belongs to a Plex rating key, which a
// new scan can change, so the plays of the last 12 months are read
// too and compared by name: any that could be this title counts.
// ============================================================
import "server-only";
import { bustCache, bustCachePrefix, cached, peekCached } from "@/lib/integrations/clients/cache";
import { tautulliCommand } from "@/lib/integrations/clients/surprise";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { logText } from "@/lib/logText";
import type { LibraryKind } from "@/lib/media/libraryTypes";
import { LIST_PAGE, tautulliListPage, tautulliSections } from "@/lib/media/tautulliLibrary";
import { QUIET_MONTHS, type HistoryState, type LastPlayed, type NoHistory } from "@/lib/media/watchTypes";
import { plain } from "@/lib/searchView";

/** How long what was read is used again; nothing needs to look more often. */
export const HISTORY_TTL_MS = 60 * 60 * 1000;
const TTL_MS = HISTORY_TTL_MS;
const MAX_PAGES = 200;
const PLAY_PAGE = 1000;
/** More plays of one sort in a year than this aren't read: 100,000. */
const MAX_PLAY_PAGES = 100;
/** Tautulli takes a day in its own time zone, so ask for a few more. */
const SPARE_MS = 3 * 86_400_000;

export interface WatchTitle {
  kind: LibraryKind;
  title: string;
  year?: number;
}

export interface WatchHistory {
  state: HistoryState;
  lastPlayed(title: WatchTitle): LastPlayed;
}

const UNKNOWN: LastPlayed = { known: false };
const without = (why: NoHistory): WatchHistory => ({ state: { known: false, why }, lastPlayed: () => UNKNOWN });

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** Tautulli escapes some of its answers as HTML. */
export const unescaped = (text: string) =>
  text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, what: string) => {
    if (what[0] !== "#") return ENTITIES[what.toLowerCase()] ?? whole;
    const code = what[1] === "x" || what[1] === "X" ? parseInt(what.slice(2), 16) : Number(what.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

/** A title as a play and a list can be compared: unescaped, without its year, plain. */
export const nameOf = (title: string | undefined) => plain(unescaped(title ?? "").replace(/\s*\(\d{4}\)\s*$/, ""));

/** Null when the title can't be told apart by name and year. */
function matchKey(kind: LibraryKind, title: string | undefined, year: unknown): string | null {
  const name = nameOf(title);
  return name && Number(year) ? `${kind}|${name}|${Number(year)}` : null;
}

const iso = (seconds: unknown): string | null => (Number(seconds) > 0 ? new Date(Number(seconds) * 1000).toISOString() : null);

/** The oldest play Tautulli knows. Throws when it can't be read; null when there is none. */
function historyStart(): Promise<string | null> {
  return cached("space:tautulli:start", TTL_MS, async () => {
    const data = await tautulliCommand<{ data?: { date?: number; started?: number }[] }>("get_history", {
      order_column: "date",
      order_dir: "asc",
      length: 1,
    });
    const first = data.data?.[0];
    return iso(first?.date ?? first?.started);
  });
}

/** Thrown when what some person watches isn't kept, so nothing can be called unwatched. */
class Untracked extends Error {}

/** Deleted people aren't listed; people without access are inactive. Throws when it can't be told. */
function everyoneTracked(): Promise<true> {
  return cached("space:tautulli:people", TTL_MS, async () => {
    const users = await tautulliCommand<{ is_active?: unknown; keep_history?: unknown }[]>("get_users");
    if (!Array.isArray(users) || users.length === 0) throw new Untracked("no people listed");
    for (const u of users) {
      if (u.is_active !== undefined && Number(u.is_active) === 0) continue;
      if (u.keep_history == null || Number(u.keep_history) !== 1) throw new Untracked("a person without history");
    }
    return true as const;
  });
}

/** The sections whose plays are kept. One that isn't listed counts as not kept. */
function trackedSections(): Promise<Set<string>> {
  return cached("space:tautulli:libraries", TTL_MS, async () => {
    const data = await tautulliCommand<{ data?: { section_id?: string | number; keep_history?: unknown }[] }>("get_libraries_table", { length: 1000 });
    if (!Array.isArray(data.data)) throw new Error("no table of libraries");
    const kept = new Set<string>();
    const not = new Set<string>();
    for (const row of data.data) (Number(row.keep_history) === 1 ? kept : not).add(String(row.section_id));
    for (const id of not) kept.delete(id);
    return kept;
  });
}

interface Play {
  title?: string;
  grandparent_title?: string;
  year?: string | number;
  date?: number;
  started?: number;
}

interface Plays {
  /** Latest play by name; for movies also by name and year, and by name alone where a play had no year. */
  series: Map<string, number>;
  movies: Map<string, number>;
}

const later = (map: Map<string, number>, key: string, at: number) => map.set(key, Math.max(at, map.get(key) ?? 0));

/** Every movie and episode play since `after`. Throws when they can't all be read. */
function playsSince(after: string): Promise<Plays> {
  // One key for every day: nothing evicts old ones, and an `after` of an hour ago asks for more, not less.
  return cached("space:tautulli:plays", TTL_MS, async () => {
    const plays: Plays = { series: new Map(), movies: new Map() };
    for (const type of ["movie", "episode"] as const) {
      // Rows received, not pages asked for: a short page in the middle must not look like the end.
      let read = 0;
      for (let page = 0; ; page++) {
        if (page === MAX_PLAY_PAGES) throw new Error("more plays than are read");
        const data = await tautulliCommand<{ recordsFiltered?: number; data?: Play[] }>("get_history", {
          media_type: type,
          after,
          grouping: 0,
          include_activity: 0,
          include_archived: 1,
          order_column: "date",
          order_dir: "desc",
          start: page * PLAY_PAGE,
          length: PLAY_PAGE,
        });
        const rows = data.data;
        const total = data.recordsFiltered;
        if (!Array.isArray(rows)) throw new Error("no list of plays");
        for (const row of rows) {
          const at = Number(row.date ?? row.started) || 0;
          const name = nameOf(type === "movie" ? row.title : row.grandparent_title);
          if (!name || !at) continue;
          // An episode's year is its own, not the series'.
          if (type === "episode") later(plays.series, name, at);
          else later(plays.movies, Number(row.year) ? `${name}|${Number(row.year)}` : name, at);
        }
        read += rows.length;
        if (total === undefined ? rows.length < PLAY_PAGE : read >= total) break;
        if (rows.length === 0) throw new Error("the list of plays ended early");
      }
    }
    return plays;
  });
}

function playedAt(plays: Plays, t: WatchTitle): number {
  const name = nameOf(t.title);
  if (!name) return 0;
  if (t.kind === "series") return plays.series.get(name) ?? 0;
  const own = t.year ? (plays.movies.get(`${name}|${t.year}`) ?? 0) : 0;
  // Without a year on either side, any of that name could be this one.
  const bare = plays.movies.get(name) ?? 0;
  const anyYear = t.year ? 0 : Math.max(0, ...[...plays.movies].filter(([key]) => key.startsWith(`${name}|`)).map(([, at]) => at));
  return Math.max(own, bare, anyYear);
}

/** The last play of this title among the plays already read, in ms; null without one. Reads nothing. */
export function lastCachedPlay(t: WatchTitle): number | null {
  const plays = peekCached<Plays>("space:tautulli:plays", TTL_MS);
  const at = plays ? playedAt(plays, t) : 0;
  return at ? at * 1000 : null;
}

/** Every row of every movie and series section, by its match key; null where two share one. */
async function rows(): Promise<Map<string, string | null | undefined>> {
  const found = new Map<string, string | null | undefined>();
  const [sections, tracked] = await Promise.all([tautulliSections(TTL_MS), trackedSections()]);
  for (const section of sections) {
    const kind = section.section_type === "movie" ? "movie" : section.section_type === "show" ? "series" : null;
    if (!kind || section.section_id == null) continue;
    for (let page = 0; ; page++) {
      if (page === MAX_PAGES) throw new Error("tautulli list is longer than is read");
      const { rows, total } = await tautulliListPage(section.section_id, page, TTL_MS);
      for (const row of rows) {
        const key = matchKey(kind, row.title, row.year);
        // A title of a library without history is unknown, wherever else it is.
        if (key) found.set(key, found.has(key) || !tracked.has(String(section.section_id)) ? undefined : iso(row.last_played));
      }
      if (rows.length === 0 || (total === undefined ? rows.length < LIST_PAGE : (page + 1) * LIST_PAGE >= total)) break;
    }
  }
  return found;
}

/** So that the next reads ask Tautulli again. */
function forget() {
  bustCachePrefix("space:tautulli:");
  bustCachePrefix("surprise:tautulli:list:");
  bustCache("surprise:tautulli:sections");
}

/**
 * `library` is everything Radarr and Sonarr hold of the kinds asked about: two of one name and
 * year there make both unknown. `fresh` reads nothing from a cache.
 */
export async function readWatchHistory(
  library: readonly WatchTitle[],
  { fresh, now = Date.now() }: { fresh?: boolean; now?: number } = {},
): Promise<WatchHistory> {
  try {
    const configs = await getServiceConfigs();
    const on = async (id: string) => configs.some((c) => c.id === id && c.active) && (await getServiceSecret(id)) != null;
    const [tautulli, jellyfin] = await Promise.all([on("tautulli"), on("jellyfin")]);
    if (!tautulli) return without("none");
    // What was played there is not in this history.
    if (jellyfin) return without("other-server");

    if (fresh) forget();
    const from = new Date(now);
    from.setUTCMonth(from.getUTCMonth() - QUIET_MONTHS);
    const after = new Date(from.getTime() - SPARE_MS).toISOString().slice(0, 10);
    await everyoneTracked();
    const [since, listed, plays] = await Promise.all([historyStart(), rows(), playsSince(after)]);
    if (!since) return without("unreadable");

    const inLibrary = new Map<string, number>();
    for (const t of library) {
      const key = matchKey(t.kind, t.title, t.year);
      if (key) inLibrary.set(key, (inLibrary.get(key) ?? 0) + 1);
    }
    return {
      state: { known: true, since },
      lastPlayed(t) {
        const key = matchKey(t.kind, t.title, t.year);
        const at = key && inLibrary.get(key) === 1 ? listed.get(key) : undefined;
        const played = playedAt(plays, t);
        // A play that could be this title counts, even where the lists can't tell it apart.
        if (played) {
          const seen = new Date(played * 1000).toISOString();
          return { known: true, at: at && at > seen ? at : seen };
        }
        return at === undefined ? UNKNOWN : { known: true, at };
      },
    };
  } catch (e) {
    console.warn(`[watch] ${logText(e)}`);
    return without(e instanceof Untracked ? "untracked" : "unreadable");
  }
}
