// ============================================================
// AERIE — "Because you watched …" (server-only)
// From the person's own last finished title. Without an account
// that is certainly theirs there is nothing, never a guess.
// ============================================================
import "server-only";
import { libraryMatches } from "@/lib/data/watchedHere";
import { libraryTitles } from "@/lib/media/library";
import { finishedHistory, type Finished, type NamedTitle } from "@/lib/media/finished";
import { SIMILAR_MAX, similarTitles } from "@/lib/media/similar";
import { watchServers } from "@/lib/media/watchAccounts";
import { nameOf } from "@/lib/media/watchHistory";
import type { LibraryKind } from "@/lib/media/libraryTypes";
import type { AppUser, DiscoverItem } from "@/lib/types";

export const BECAUSE_DAYS = 60;
/** How many of the latest titles are tried until one is found in the library. */
const TRIED = 5;
export const BECAUSE_MIN = 4;

export interface Because {
  /** the watched title's name */
  title: string;
  items: DiscoverItem[];
}

interface Source {
  kind: LibraryKind;
  tmdbId: number;
  title: string;
}

/** The library's title for a play, by kind, name and year; null when none or several fit. */
async function inLibrary(play: Finished, named: NamedTitle): Promise<Source | null> {
  const { titles } = await libraryTitles(play.kind);
  const found = libraryMatches({ ...named, kind: play.kind }, titles);
  const match = found.length === 1 ? found[0] : undefined;
  const tmdbId = play.kind === "movie" ? match?.tmdbId : match?.seriesTmdbId;
  return match && tmdbId ? { kind: play.kind, tmdbId, title: match.title } : null;
}

async function source(titles: Finished[], since: number): Promise<Source | null> {
  const tried = new Set<string>();
  for (const play of titles) {
    if (tried.size === TRIED || play.at < since) return null;
    const named = await play.named();
    // The same title on both servers counts once.
    const key = `${play.kind}:${named ? `${nameOf(named.title)}:${named.year}` : play.key}`;
    if (tried.has(key)) continue;
    tried.add(key);
    const found = named && (await inLibrary(play, named));
    if (found) return found;
  }
  return null;
}

/** Null when there is no row to show. Throws when something can't be read. */
export async function because(user: Pick<AppUser, "id" | "role" | "groups">, now = Date.now()): Promise<Because | null> {
  const accounts = (await watchServers(user)).filter((s) => s.account === "known");
  if (accounts.length === 0) return null;
  const history = await finishedHistory(accounts);
  const from = await source(history.titles, now - BECAUSE_DAYS * 86_400_000);
  if (!from) return null;
  const items = (await similarTitles(from.kind, from.tmdbId)).filter((t) => !history.watched(t)).slice(0, SIMILAR_MAX);
  return items.length < BECAUSE_MIN ? null : { title: from.title, items };
}
