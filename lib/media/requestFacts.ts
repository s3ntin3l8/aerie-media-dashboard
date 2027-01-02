// ============================================================
// AERIE — what Radarr and Sonarr hold of requested titles (server-only)
// Release dates and files. When a read fails the last good answer
// stands; without one the answer is "unknown" (null), never "none".
// ============================================================
import "server-only";
import { arrGet } from "@/lib/integrations/clients/arr";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { fileWords } from "@/lib/media/fileWords";
import { fileOf, type ArrFile } from "@/lib/media/title";

export interface MovieFacts {
  hasFile: boolean;
  /** false while Radarr says it is not out yet. */
  isAvailable?: boolean;
  inCinemas?: string;
  digitalRelease?: string;
  physicalRelease?: string;
  fileAdded?: string;
  /** The file in a few words, "4K, Dolby Vision, Atmos". */
  quality?: string;
}

export interface SeasonFacts {
  season: number;
  have: number;
  total: number;
  previousAiring?: string;
  nextAiring?: string;
}

export interface SeriesFacts {
  id: number;
  tmdbId?: number;
  seasons: SeasonFacts[];
}

const TTL_MS = 20_000;

/** Shares a read for 20 seconds; after a failure the last good value, else null. */
function lastGood<T>(read: () => Promise<T>) {
  let good: { at: number; value: T } | null = null;
  let pending: Promise<T | null> | null = null;
  const get = (): Promise<T | null> => {
    if (good && Date.now() - good.at < TTL_MS) return Promise.resolve(good.value);
    pending ??= read()
      .then((value) => {
        good = { at: Date.now(), value };
        return value as T | null;
      })
      .catch((e) => {
        console.warn(`[requests] ${e instanceof Error ? e.message : String(e)}`);
        return good?.value ?? null;
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  };
  const clear = () => {
    good = null;
  };
  return { get, clear };
}

interface RadarrMovie {
  tmdbId?: number;
  hasFile?: boolean;
  isAvailable?: boolean;
  inCinemas?: string;
  digitalRelease?: string;
  physicalRelease?: string;
  movieFile?: ArrFile & { dateAdded?: string };
}

const movies = lastGood(async () => {
  const list = await arrGet<RadarrMovie[]>("radarr", "/api/v3/movie", 10_000);
  return new Map<number, MovieFacts>(
    list
      .filter((m) => m.tmdbId)
      .map((m) => [
        m.tmdbId!,
        {
          hasFile: Boolean(m.hasFile),
          isAvailable: m.isAvailable,
          inCinemas: m.inCinemas,
          digitalRelease: m.digitalRelease,
          physicalRelease: m.physicalRelease,
          fileAdded: m.movieFile?.dateAdded,
          quality: m.movieFile ? fileWords(fileOf(m.movieFile)) : undefined,
        },
      ]),
  );
});

interface SonarrSeries {
  id: number;
  tmdbId?: number;
  seasons?: {
    seasonNumber: number;
    statistics?: { episodeFileCount?: number; totalEpisodeCount?: number; previousAiring?: string; nextAiring?: string };
  }[];
}

const series = lastGood(async () => {
  const list = await arrGet<SonarrSeries[]>("sonarr", "/api/v3/series", 10_000);
  return list.map<SeriesFacts>((s) => ({
    id: s.id,
    tmdbId: s.tmdbId,
    seasons: (s.seasons ?? [])
      .filter((x) => x.seasonNumber > 0)
      .map((x) => ({
        season: x.seasonNumber,
        have: x.statistics?.episodeFileCount ?? 0,
        total: x.statistics?.totalEpisodeCount ?? 0,
        previousAiring: x.statistics?.previousAiring,
        nextAiring: x.statistics?.nextAiring,
      })),
  }));
});

/** A switched-off or unconfigured service is not asked. */
async function on(id: "radarr" | "sonarr"): Promise<boolean> {
  const configs = await getServiceConfigs();
  return configs.some((c) => c.id === id && c.active) && (await getServiceSecret(id)) != null;
}

export async function movieFacts(): Promise<Map<number, MovieFacts> | null> {
  return (await on("radarr")) ? movies.get() : null;
}

export async function seriesFacts(): Promise<SeriesFacts[] | null> {
  return (await on("sonarr")) ? series.get() : null;
}

/** Tests only. */
export function clearRequestFacts(): void {
  movies.clear();
  series.clear();
}
