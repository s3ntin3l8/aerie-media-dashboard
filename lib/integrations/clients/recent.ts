// ============================================================
// AERIE — everything added to the library since a date (server-only)
// The "New here" row needs a month of additions, far more than the
// six the dashboard panel reads. Read in pages, newest first, until
// one reaches back past the date.
// ============================================================
import "server-only";
import { serviceClient } from "../serviceClient";
import { cached } from "./cache";
import { tautulliRecentItem, type TautulliRecent } from "./tautulli";
import { jellyfinRecentItem, type JellyfinItem } from "./jellyfin";
import type { RecentItem } from "@/lib/types";

const PAGE = 100;
// Bounds a library import: 500 additions are more than the row can show anyway.
const MAX_PAGES = 5;

async function pagedSince(since: number, page: (start: number) => Promise<RecentItem[]>): Promise<RecentItem[]> {
  const out: RecentItem[] = [];
  for (let i = 0; i < MAX_PAGES; i++) {
    const items = await page(i * PAGE);
    out.push(...items.map((item, n) => ({ ...item, id: `${item.id}-${i * PAGE + n}` })));
    const last = items.at(-1)?.added;
    if (items.length < PAGE || !last || Date.parse(last) < since) break;
  }
  return out.filter((item) => item.added && Date.parse(item.added) >= since);
}

// Keyed by the day, so the moving cutoff does not defeat the cache.
const dayKey = (since: number) => Math.floor(since / 86_400_000);

export function tautulliAddedSince(since: number): Promise<RecentItem[]> {
  return cached(`tautulli:since:${dayKey(since)}`, 3 * 60 * 1000, async () => {
    const { baseUrl, apiKey, json } = await serviceClient("tautulli");
    return pagedSince(since, async (start) => {
      const data = await json<{ response: { data: { recently_added: TautulliRecent[] } } }>(
        `${baseUrl}/api/v2?apikey=${apiKey}&cmd=get_recently_added&count=${PAGE}&start=${start}`,
        { service: "tautulli", timeoutMs: 10000 },
      );
      return (data.response?.data?.recently_added ?? []).map(tautulliRecentItem);
    });
  });
}

export function jellyfinAddedSince(since: number): Promise<RecentItem[]> {
  return cached(`jellyfin:since:${dayKey(since)}`, 3 * 60 * 1000, async () => {
    const { baseUrl, apiKey, json } = await serviceClient("jellyfin");
    return pagedSince(since, async (start) => {
      const data = await json<{ Items?: JellyfinItem[] }>(
        `${baseUrl}/Items?SortBy=DateCreated&SortOrder=Descending&Recursive=true&StartIndex=${start}&Limit=${PAGE}&IncludeItemTypes=Movie,Episode&Fields=ProductionYear,DateCreated`,
        { service: "jellyfin", headers: { Authorization: `MediaBrowser Token="${apiKey}"` }, timeoutMs: 10000 },
      );
      return (data.Items ?? []).map(jellyfinRecentItem);
    });
  });
}
