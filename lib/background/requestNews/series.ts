// ============================================================
// AERIE — job `requests`: new episodes (server-only)
// What counts is an episode the media server has that it didn't have
// before. Arrivals are collected per season until they have been
// quiet for a while; then one message per season and day, to who asked
// and to who follows the series (only what arrived after they started).
// ============================================================
import "server-only";
import { NEW_FOR_MS, type RequestMemo } from "@/lib/background/requestNews/compare";
import { covers, readyUrl, REQUESTS_PAGE, seasonRecipients } from "@/lib/background/requestNews/recipients";
import type { People } from "@/lib/background/requestNews/people";
import { episodesText } from "@/lib/background/requestNews/texts";
import { errorText } from "@/lib/background/scheduler";
import type { jobState } from "@/lib/background/state";
import { followedShows, type FollowedShow } from "@/lib/follows/shows";
import { jellyfinAddedSince, tautulliAddedSince } from "@/lib/integrations/clients/recent";
import { jellyfinEpisodes, plexEpisodes, type LibraryEpisode } from "@/lib/integrations/clients/libraryEpisodes";
import { overseerrTitle } from "@/lib/integrations/clients/overseerr-title";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import type { NotificationKind } from "@/lib/notifications/kinds";
import { notify } from "@/lib/notifications/send";

/** Arrivals must be this quiet before they are told, but are not held longer than the maximum. */
export const QUIET_FOR_MS = 10 * 60_000;
export const HOLD_MAX_MS = 60 * 60_000;
/** A series is read again after this even when nothing hints at news. */
export const RECHECK_MS = 30 * 60_000;
export const SERIES_PER_RUN = 20;

interface Waiting {
  episodes: number[];
  /** When the media server got each of them, by number. */
  added?: Record<number, number>;
  since: number;
  last: number;
}

export interface SeriesMemo {
  /** Episode numbers the media server has had, by season. */
  have: Record<string, number[]>;
  waiting: Record<string, Waiting>;
  /** The day each season was last told. */
  told: Record<string, string>;
  checked: number;
}

interface Source {
  id: "tautulli" | "jellyfin";
  key: (of: Pick<RequestMemo, "plex" | "jellyfin">) => string | undefined;
  episodes: typeof plexEpisodes;
  added: typeof tautulliAddedSince;
}

const SOURCES: Source[] = [
  { id: "tautulli", key: (m) => m.plex, episodes: plexEpisodes, added: tautulliAddedSince },
  { id: "jellyfin", key: (m) => m.jellyfin, episodes: jellyfinEpisodes, added: jellyfinAddedSince },
];

async function sources(): Promise<Source[]> {
  const configs = await getServiceConfigs();
  const on = await Promise.all(SOURCES.map(async (s) => configs.some((c) => c.id === s.id && c.active) && (await getServiceSecret(s.id)) != null));
  return SOURCES.filter((_, i) => on[i]);
}

/** When each show last had an addition. A failed read gives no hint; the recheck finds it. */
async function additions(list: Source[], now: number): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const source of list) {
    const items = await source.added(now - 2 * 86_400_000).catch(() => []);
    for (const item of items) {
      const show = item.grandparentRatingKey ?? (item.grain === "show" ? item.ratingKey : undefined);
      const at = Date.parse(item.added ?? "");
      if (item.kind !== "series" || !show || Number.isNaN(at)) continue;
      const key = `${source.id}:${show}`;
      out.set(key, Math.max(at, out.get(key) ?? 0));
    }
  }
  return out;
}

const day = (ms: number) => new Date(ms).toLocaleDateString("en-CA");

interface Show {
  tmdbId: number;
  tvdbId?: number;
  requests: RequestMemo[];
  /** Since when each person follows the series. */
  followers: Map<string, number>;
  source: Source;
  key: string;
  seasons: Set<number>;
}

/** Every season but the specials. */
const everySeason = () => Array.from({ length: 50 }, (_, i) => i + 1);

/** The series someone asked for or follows, as one media server knows them. */
export function watchedShows(memos: Iterable<RequestMemo>, list: Source[], followed: FollowedShow[] = []): Show[] {
  const byShow = new Map<number, { requests: RequestMemo[]; follows: FollowedShow[] }>();
  const entry = (tmdbId: number) => {
    const found = byShow.get(tmdbId) ?? { requests: [], follows: [] };
    byShow.set(tmdbId, found);
    return found;
  };
  for (const memo of memos) {
    if (memo.type !== "tv" || memo.is4k || memo.standing !== "approved" || !memo.tmdbId) continue;
    entry(memo.tmdbId).requests.push(memo);
  }
  for (const show of followed) entry(show.tmdbId).follows.push(show);
  return [...byShow].flatMap(([tmdbId, { requests, follows }]) => {
    for (const source of list) {
      const key = [...requests, ...follows].map(source.key).find(Boolean);
      if (!key) continue;
      // A request that names no season covers them all.
      const seasons = new Set(requests.flatMap((r) => (r.seasons.length ? r.seasons : everySeason())));
      if (follows.length) for (const season of everySeason()) seasons.add(season);
      const followers = new Map(follows.flatMap((f) => [...f.followers]));
      const tvdbId = requests.find((r) => r.tvdbId)?.tvdbId ?? follows[0]?.tvdbId;
      return [{ tmdbId, tvdbId, requests, followers, source, key, seasons }];
    }
    return [];
  });
}

/** Add what is new since the last read to what waits to be told. */
export function collect(
  memo: SeriesMemo,
  show: Pick<Show, "requests" | "followers">,
  episodes: LibraryEpisode[],
  since: number,
  now: number,
): SeriesMemo {
  const have = { ...memo.have };
  const waiting = { ...memo.waiting };
  for (const { season, number, added } of episodes) {
    if (have[season]?.includes(number)) continue;
    have[season] = [...(have[season] ?? []), number];
    // Not news: there before the first run, before anyone asked or followed, or long ago.
    const wanted = Math.min(
      ...show.requests.filter((r) => covers(r, season)).map((r) => r.created),
      ...(season > 0 ? show.followers.values() : []),
    );
    if (added === undefined || added < Math.max(since, wanted, now - NEW_FOR_MS)) continue;
    const held = waiting[season];
    waiting[season] = {
      episodes: [...(held?.episodes ?? []), number],
      added: { ...held?.added, [number]: added },
      since: held?.since ?? now,
      last: now,
    };
  }
  return { ...memo, have, waiting, checked: now };
}

export function due(memo: SeriesMemo, season: string, now: number): boolean {
  const held = memo.waiting[season];
  if (!held || memo.told[season] === day(now)) return false;
  return now - held.last >= QUIET_FOR_MS || now - held.since >= HOLD_MAX_MS;
}

const without = <T>(record: Record<string, T>, key: string): Record<string, T> =>
  Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));

async function tell(state: ReturnType<typeof jobState>, stateKey: string, memo: SeriesMemo, show: Show, season: string, people: People, now: number) {
  const held = memo.waiting[season];
  const after: SeriesMemo = { ...memo, waiting: without(memo.waiting, season), told: { ...memo.told, [season]: day(now) } };
  const number = Number(season);
  const recipients = seasonRecipients(show, number, held, people);
  if (recipients.length === 0) {
    const dropped: SeriesMemo = { ...memo, waiting: without(memo.waiting, season) };
    await state.set(stateKey, dropped);
    return dropped;
  }
  const title = await overseerrTitle(show.tmdbId, "series");
  const listed = title.seasons.find((s) => s.seasonNumber === number)?.episodeCount;
  const complete = title.seasonStatus.get(number) === 5 || (!!listed && memo.have[season].length >= listed);
  // One message for all who are told the same.
  const messages = new Map<string, { userIds: string[]; kinds: NotificationKind[]; url: string; count: number }>();
  for (const { userId, kinds, count } of recipients) {
    const url = readyUrl({ type: "tv", tmdbId: show.tmdbId, tvdbId: show.tvdbId }, userId, people);
    const key = JSON.stringify([url, kinds, count]);
    const message = messages.get(key) ?? { userIds: [], kinds, url, count };
    message.userIds.push(userId);
    messages.set(key, message);
  }
  await state.once(stateKey, after, async () => {
    let first = true;
    for (const { userIds, kinds, url, count } of messages.values()) {
      const whole = complete && count >= memo.have[season].length;
      const text = episodesText(title.title, number, count, whole, url !== REQUESTS_PAGE);
      try {
        await notify({ userIds, kind: kinds.length === 1 ? kinds[0] : kinds, url, ...text });
      } catch (e) {
        // Taking the record back would repeat the message to those who already have it.
        if (first) throw e;
        console.warn(`[background] "requests": not sent: ${errorText(e)}`);
      }
      first = false;
    }
  });
  return after;
}

export async function newEpisodes(input: {
  state: ReturnType<typeof jobState>;
  requests: Iterable<RequestMemo>;
  people: () => Promise<People>;
  since: number;
  signal: AbortSignal;
}): Promise<void> {
  const { state, signal, since } = input;
  const now = Date.now();
  const known = await state.entries<SeriesMemo>("s:");
  const requests = [...input.requests];
  const list = await sources();
  const followed = await followedShows(state, requests, signal, now);
  const shows = watchedShows(requests, list, followed);
  const hints = shows.length ? await additions(list, now) : new Map<string, number>();

  const queue = shows
    .map((show) => {
      const stateKey = `s:${show.tmdbId}`;
      const memo = known.get(stateKey);
      const urgent = !memo || Object.keys(memo.waiting).length > 0 || (hints.get(`${show.source.id}:${show.key}`) ?? 0) > memo.checked;
      return { show, stateKey, memo, urgent, checked: memo?.checked ?? 0 };
    })
    .filter((q) => q.urgent || now - q.checked >= RECHECK_MS)
    .sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.checked - b.checked)
    .slice(0, SERIES_PER_RUN);

  for (const { show, stateKey, memo } of queue) {
    signal.throwIfAborted();
    try {
      const episodes = await show.source.episodes(show.key, show.seasons);
      let next = collect(memo ?? { have: {}, waiting: {}, told: {}, checked: 0 }, show, episodes, since, now);
      await state.set(stateKey, next);
      for (const season of Object.keys(next.waiting)) {
        if (due(next, season, now)) next = await tell(state, stateKey, next, show, season, await input.people(), now);
      }
    } catch (e) {
      signal.throwIfAborted();
      console.warn(`[background] "requests": series ${show.tmdbId} not reported: ${errorText(e)}`);
    }
  }

  // A series nobody has a request for or follows any more is forgotten.
  const asked = new Set([...requests, ...followed].map((r) => `s:${r.tmdbId}`));
  for (const key of known.keys()) if (!asked.has(key)) await state.delete(key);
}
