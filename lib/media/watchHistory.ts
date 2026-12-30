// ============================================================
// AERIE — when the library's titles were last watched (server-only)
// From Tautulli's library lists, never one call per title. Those
// lists carry no TMDB or TVDB id, so a title is matched by name and
// year, and only when both sides have exactly one of that pair.
// Everything else is "unknown", not "never watched".
// ============================================================
import "server-only";
import { cached } from "@/lib/integrations/clients/cache";
import { tautulliCommand } from "@/lib/integrations/clients/surprise";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { logText } from "@/lib/logText";
import type { LibraryKind } from "@/lib/media/libraryTypes";
import { LIST_PAGE, tautulliListPage, tautulliSections } from "@/lib/media/tautulliLibrary";
import type { HistoryState, LastPlayed, NoHistory } from "@/lib/media/watchTypes";
import { plain } from "@/lib/searchView";

const TTL_MS = 60 * 60 * 1000;
const MAX_PAGES = 200;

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

/** Null when the title can't be told apart by name and year. */
function matchKey(kind: LibraryKind, title: string | undefined, year: unknown): string | null {
  const name = plain((title ?? "").replace(/\s*\(\d{4}\)\s*$/, ""));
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

/** Every row of every movie and series section, by its match key; null where two share one. */
async function rows(): Promise<Map<string, string | null | undefined>> {
  const found = new Map<string, string | null | undefined>();
  const sections = await tautulliSections(TTL_MS);
  for (const section of sections) {
    const kind = section.section_type === "movie" ? "movie" : section.section_type === "show" ? "series" : null;
    if (!kind || section.section_id == null) continue;
    for (let page = 0; ; page++) {
      if (page === MAX_PAGES) throw new Error("tautulli list is longer than is read");
      const { rows, total } = await tautulliListPage(section.section_id, page, TTL_MS);
      for (const row of rows) {
        const key = matchKey(kind, row.title, row.year);
        if (key) found.set(key, found.has(key) ? undefined : iso(row.last_played));
      }
      if (rows.length === 0 || (total === undefined ? rows.length < LIST_PAGE : (page + 1) * LIST_PAGE >= total)) break;
    }
  }
  return found;
}

/**
 * `library` is everything Radarr and Sonarr hold of the kinds asked about: two of one name and
 * year there make both unknown.
 */
export async function readWatchHistory(library: readonly WatchTitle[]): Promise<WatchHistory> {
  try {
    const configs = await getServiceConfigs();
    const on = async (id: string) => configs.some((c) => c.id === id && c.active) && (await getServiceSecret(id)) != null;
    const [tautulli, jellyfin] = await Promise.all([on("tautulli"), on("jellyfin")]);
    if (!tautulli) return without("none");
    // What was played there is not in this history.
    if (jellyfin) return without("other-server");

    const [since, listed] = await Promise.all([historyStart(), rows()]);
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
        return at === undefined ? UNKNOWN : { known: true, at };
      },
    };
  } catch (e) {
    console.warn(`[watch] ${logText(e)}`);
    return without("unreadable");
  }
}
