// ============================================================
// AERIE — the episodes a media server has of one series (server-only)
// Plex through Tautulli, or Jellyfin. Not cached: it is compared
// with what was there last time, so a failed read throws.
// ============================================================
import "server-only";
import { IntegrationError } from "../http";
import { serviceClient } from "../serviceClient";

export interface LibraryEpisode {
  season: number;
  number: number;
  /** When the media server got it, in ms. */
  added?: number;
}

const TIMEOUT_MS = 8_000;
const isNumber = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;

interface PlexChild {
  media_type?: string;
  media_index?: string | number;
  rating_key?: string | number;
  added_at?: string | number;
}

const index = (value: string | number | undefined) => (value === undefined || value === "" ? NaN : Number(value));

/** The episodes of `seasons` of the show with this Plex rating key. */
export async function plexEpisodes(showKey: string, seasons: ReadonlySet<number>): Promise<LibraryEpisode[]> {
  const { baseUrl, apiKey, json } = await serviceClient("tautulli");
  const children = async (ratingKey: string, mediaType: "show" | "season") => {
    const data = await json<{ response?: { result?: string; data?: { children_list?: PlexChild[] } } }>(
      `${baseUrl}/api/v2?apikey=${apiKey}&cmd=get_children_metadata&rating_key=${encodeURIComponent(ratingKey)}&media_type=${mediaType}`,
      { service: "tautulli", timeoutMs: TIMEOUT_MS },
    );
    const list = data.response?.data?.children_list;
    if (data.response?.result === "error" || !Array.isArray(list)) throw new IntegrationError("tautulli", "no list of children");
    return list;
  };
  const wanted = (await children(showKey, "show")).filter(
    (s) => s.media_type === "season" && s.rating_key != null && seasons.has(index(s.media_index)),
  );
  const out: LibraryEpisode[] = [];
  for (const season of wanted) {
    for (const e of await children(String(season.rating_key), "season")) {
      const number = index(e.media_index);
      if (e.media_type !== "episode" || !isNumber(number)) continue;
      const added = Number(e.added_at);
      out.push({ season: index(season.media_index), number, added: added > 0 ? added * 1000 : undefined });
    }
  }
  return out;
}

interface JellyfinEpisode {
  ParentIndexNumber?: number;
  IndexNumber?: number;
  /** A file that holds two or more episodes. */
  IndexNumberEnd?: number;
  DateCreated?: string;
}

/** The episodes of `seasons` of the series with this Jellyfin id. Listed but absent ones don't count. */
export async function jellyfinEpisodes(seriesId: string, seasons: ReadonlySet<number>): Promise<LibraryEpisode[]> {
  const { baseUrl, apiKey, json } = await serviceClient("jellyfin");
  const data = await json<{ Items?: JellyfinEpisode[] }>(
    `${baseUrl}/Items?ParentId=${encodeURIComponent(seriesId)}&Recursive=true&IncludeItemTypes=Episode&ExcludeLocationTypes=Virtual&Fields=DateCreated`,
    { service: "jellyfin", headers: { Authorization: `MediaBrowser Token="${apiKey}"` }, timeoutMs: TIMEOUT_MS },
  );
  if (!Array.isArray(data?.Items)) throw new IntegrationError("jellyfin", "no list of episodes");
  return data.Items.flatMap((e) => {
    const { ParentIndexNumber: season, IndexNumber: first } = e;
    if (!isNumber(season) || !isNumber(first) || !seasons.has(season)) return [];
    const at = e.DateCreated ? Date.parse(e.DateCreated) : NaN;
    const added = Number.isNaN(at) ? undefined : at;
    const last = isNumber(e.IndexNumberEnd) && e.IndexNumberEnd > first ? Math.min(e.IndexNumberEnd, first + 10) : first;
    return Array.from({ length: last - first + 1 }, (_, i) => ({ season, number: first + i, added }));
  });
}
