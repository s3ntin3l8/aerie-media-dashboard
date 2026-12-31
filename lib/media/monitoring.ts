// ============================================================
// AERIE — monitoring and searches in Radarr and Sonarr (server-only)
// Record ids are read fresh from the public id and checked before
// anything is sent. Callers check `library` write first.
// ============================================================
import "server-only";
import { arrGet, arrSend } from "@/lib/integrations/clients/arr";
import { arrQueueAll } from "@/lib/integrations/clients/arrQueueFull";
import { bustCache } from "@/lib/integrations/clients/cache";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { clearDownloads } from "@/lib/media/downloads";
import { bustLibrary } from "@/lib/media/libraryCache";
import { bustTitle } from "@/lib/media/title";
import type { MonitorTarget } from "@/lib/media/monitorTypes";

export type ArrId = "radarr" | "sonarr";

const TIMEOUT_MS = 8_000;
const MAX_EPISODES = 200;

export const arrFor = (target: MonitorTarget): ArrId => (target.kind === "movie" ? "radarr" : "sonarr");

/** The title is not (or no longer) what the browser showed. The message is for anyone. */
export class NotThere extends Error {}

const positive = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
const inRange = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < 10_000;

/** A copy with only the fields of a target, or null for anything a browser shouldn't send. */
export function parseTarget(value: unknown): MonitorTarget | null {
  if (!value || typeof value !== "object") return null;
  const t = value as Record<string, unknown>;
  if (t.kind === "movie") return positive(t.tmdbId) ? { kind: "movie", tmdbId: t.tmdbId } : null;
  if (t.kind !== "series" || !positive(t.tvdbId)) return null;
  if (t.season !== undefined && !inRange(t.season)) return null;
  if (t.episodes !== undefined) {
    const list = t.episodes;
    if (t.season === undefined || !Array.isArray(list) || list.length === 0 || list.length > MAX_EPISODES || !list.every(inRange)) return null;
  }
  return {
    kind: "series",
    tvdbId: t.tvdbId,
    ...(t.season === undefined ? {} : { season: t.season as number }),
    ...(t.episodes === undefined ? {} : { episodes: [...new Set(t.episodes as number[])] }),
  };
}

export interface TitleRecord {
  id: number;
  title: string;
  /** The whole record as the *arr answered it. */
  source?: unknown;
}

/** The *arr's record of this title, checked to really be it. */
export async function findRecord(target: MonitorTarget): Promise<TitleRecord> {
  const service = arrFor(target);
  const configs = await getServiceConfigs();
  if (!configs.some((c) => c.id === service && c.active) || (await getServiceSecret(service)) == null) {
    throw new Error(`${service} is not set up`);
  }
  const movie = target.kind === "movie";
  const path = movie ? `/api/v3/movie?tmdbId=${target.tmdbId}` : `/api/v3/series?tvdbId=${target.tvdbId}`;
  const found = await arrGet<{ id?: number; tmdbId?: number; tvdbId?: number; title?: string }[]>(service, path, TIMEOUT_MS);
  const record = found.find((r) => (target.kind === "movie" ? r.tmdbId === target.tmdbId : r.tvdbId === target.tvdbId));
  if (!record || !positive(record.id)) throw new NotThere("This title is no longer in the library.");
  return { id: record.id, title: record.title ?? (movie ? "Movie" : "Series"), source: record };
}

/** The record ids of the named episodes; all of them have to be there. */
export async function findEpisodes(seriesId: number, season: number, numbers: number[]): Promise<number[]> {
  const list = await arrGet<{ id: number; seasonNumber: number; episodeNumber: number }[]>(
    "sonarr",
    `/api/v3/episode?seriesId=${seriesId}&seasonNumber=${season}`,
    TIMEOUT_MS,
  );
  return numbers.map((n) => {
    const episode = list.find((e) => e.seasonNumber === season && e.episodeNumber === n);
    if (!episode) throw new NotThere("This episode is no longer listed.");
    return episode.id;
  });
}

const pad = (n: number) => String(n).padStart(2, "0");

/** What the action log says was changed. */
export function targetName(target: MonitorTarget, record: TitleRecord): string {
  if (target.kind === "movie" || target.season === undefined) return record.title;
  if (!target.episodes) return `${record.title} season ${target.season}`;
  return `${record.title} ${target.episodes.map((e) => `S${pad(target.season!)}E${pad(e)}`).join(", ")}`;
}

// One store per process: Next loads server actions and route handlers as separate modules.
interface Search {
  at: number;
  name: string;
  target: MonitorTarget;
  /** The downloads that were already in the queue; null when it couldn't be read. */
  before: Set<string> | null;
}
const shared = globalThis as typeof globalThis & {
  __aerieMonitoring?: { locks: Map<number, Promise<unknown>>; searches: Map<string, Search> };
};
const { locks, searches } = (shared.__aerieMonitoring ??= { locks: new Map(), searches: new Map() });

/** One change at a time per series: a season change sends the whole series back. */
export function withSeriesLock<T>(seriesId: number, fn: () => Promise<T>): Promise<T> {
  const run = (locks.get(seriesId) ?? Promise.resolve()).then(fn, fn);
  const settled = run.catch(() => {});
  locks.set(seriesId, settled);
  void settled.then(() => {
    if (locks.get(seriesId) === settled) locks.delete(seriesId);
  });
  return run;
}

interface SeriesResource {
  tvdbId?: number;
  seasons?: { seasonNumber: number; monitored?: boolean }[];
}

/** Change one season, and send every other field back as it came. Call inside withSeriesLock(). */
export async function setSeasonMonitored(record: TitleRecord, tvdbId: number, season: number, monitored: boolean): Promise<void> {
  const series = await arrGet<SeriesResource>("sonarr", `/api/v3/series/${record.id}`, TIMEOUT_MS);
  if (series.tvdbId !== tvdbId || !series.seasons?.some((s) => s.seasonNumber === season)) {
    throw new NotThere("This season is no longer listed.");
  }
  await arrSend("sonarr", "PUT", `/api/v3/series/${record.id}`, {
    ...series,
    seasons: series.seasons.map((s) => (s.seasonNumber === season ? { ...s, monitored } : s)),
  });
}

/** Forget what is kept about a title, so the next read asks again. */
export function bustMonitoring(target: MonitorTarget, recordId?: number): void {
  if (target.kind === "movie") {
    bustTitle("movie", target.tmdbId);
    bustCache("radarr:movieindexes");
  } else {
    bustTitle("series", target.tvdbId);
    if (recordId) bustCache(`sonarr:seriesmeta:${recordId}`);
  }
  bustCache(`calendar:${arrFor(target)}`);
  bustLibrary(arrFor(target));
  clearDownloads();
}

/** The queue's downloads for exactly this target, read now. */
export async function queuedFor(target: MonitorTarget): Promise<Set<string> | null> {
  try {
    const records = await arrQueueAll(arrFor(target));
    const mine = records.filter((r) => {
      if (target.kind === "movie") return r.movie?.tmdbId === target.tmdbId;
      if (r.series?.tvdbId !== target.tvdbId) return false;
      if (target.season === undefined) return true;
      if ((r.episode?.seasonNumber ?? r.seasonNumber) !== target.season) return false;
      return !target.episodes || target.episodes.includes(r.episode?.episodeNumber ?? -1);
    });
    return new Set(mine.map((r) => r.downloadId || `q${r.id}`));
  } catch (e) {
    console.warn(`[monitoring] queue: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

const SEARCH_KEEP_MS = 10 * 60_000;
const SEARCH_MAX = 500;

export function rememberSearch(service: ArrId, commandId: number, search: Omit<Search, "at">): void {
  const now = Date.now();
  for (const [key, s] of searches) if (now - s.at > SEARCH_KEEP_MS || searches.size >= SEARCH_MAX) searches.delete(key);
  const key = `${service}:${commandId}`;
  // The *arr answers a second identical search with the running command: keep what was there first.
  const held = searches.get(key);
  if (held?.name === search.name && JSON.stringify(held.target) === JSON.stringify(search.target)) return;
  searches.set(key, { at: now, ...search });
}

/** A search Aerie started, or undefined: other commands are not read. */
export function knownSearch(service: ArrId, commandId: number): Search | undefined {
  const search = searches.get(`${service}:${commandId}`);
  return search && Date.now() - search.at <= SEARCH_KEEP_MS ? search : undefined;
}

/**
 * Turn monitoring of a movie, a series, a season or episodes on or off. Needs no session, so a
 * background job can use it too. `run` goes around the write itself (the actions record it there);
 * the caller checks who may, and calls bustMonitoring() afterwards, also when this fails.
 */
export async function sendMonitored(
  target: MonitorTarget,
  record: TitleRecord,
  monitored: boolean,
  run: (send: () => Promise<unknown>) => Promise<unknown> = (send) => send(),
): Promise<void> {
  if (target.kind === "movie") {
    await run(() => arrSend("radarr", "PUT", "/api/v3/movie/editor", { movieIds: [record.id], monitored }));
    return;
  }
  const { season, episodes, tvdbId } = target;
  if (episodes) {
    const episodeIds = await findEpisodes(record.id, season!, episodes);
    await run(() => arrSend("sonarr", "PUT", "/api/v3/episode/monitor", { episodeIds, monitored }));
    return;
  }
  // The series and its seasons live in one record, so these two go one after the other.
  await withSeriesLock(record.id, () =>
    run(() =>
      season === undefined
        ? arrSend("sonarr", "PUT", "/api/v3/series/editor", { seriesIds: [record.id], monitored })
        : setSeasonMonitored(record, tvdbId, season, monitored),
    ),
  );
}
