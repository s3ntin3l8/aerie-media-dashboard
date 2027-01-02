// ============================================================
// AERIE — "Carry on watching": what one person stopped halfway (server-only)
// One entry per movie or series, from the servers and accounts
// watchServers() names for them and no others. Per title the
// latest play counts: finished or playing now means no entry.
// ============================================================
import "server-only";
import { neutralArtwork } from "@/lib/data/redact";
import { accountPlays, type Play } from "@/lib/media/carryOnPlays";
import { CARRY_ON_MAX, type CarryOnItem } from "@/lib/media/carryOnTypes";
import { withSeriesIds } from "@/lib/media/seriesIds";
import { watchServers, type KnownAccount } from "@/lib/media/watchAccounts";
import { plain } from "@/lib/searchView";
import type { AppUser } from "@/lib/types";

/** One server's ids say it; across servers the TMDB id, or the name (and a movie's year). */
function sameTitle(a: Play, b: Play): boolean {
  if (a.kind !== b.kind) return false;
  if (a.server === b.server) return a.key === b.key;
  if (a.tmdbId && b.tmdbId) return a.tmdbId === b.tmdbId;
  return !!plain(a.name) && plain(a.name) === plain(b.name) && (!a.year || !b.year || a.year === b.year);
}

/** Newest first, one per title, and only where the latest play was stopped halfway. */
export function unfinished(plays: Play[]): CarryOnItem[] {
  const seen: Play[] = [];
  const items: CarryOnItem[] = [];
  for (const play of [...plays].sort((a, b) => b.at - a.at)) {
    if (seen.some((s) => sameTitle(s, play))) continue;
    seen.push(play);
    if (play.item) items.push(play.item);
  }
  return items.slice(0, CARRY_ON_MAX);
}

export async function carryOn(user: AppUser): Promise<CarryOnItem[]> {
  const accounts = (await watchServers(user)).filter((s): s is KnownAccount => s.account === "known");
  const plays = await Promise.all(
    accounts.map((a) =>
      accountPlays(a).catch((e) => {
        console.warn(`[carry-on] ${a.server} plays not readable: ${e instanceof Error ? e.message : String(e)}`);
        return [];
      }),
    ),
  );
  // A series' page goes by its TVDB id, which Jellyfin doesn't give.
  const items = await withSeriesIds(unfinished(plays.flat()), (i) =>
    i.kind !== "series" ? null : i.tmdbId ? { tmdbId: i.tmdbId } : { title: i.title },
  );
  return user.role === "admin" ? items : neutralArtwork(items);
}
