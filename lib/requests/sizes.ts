// ============================================================
// AERIE — how big a request will be, and what room there is
// (server-only). Extras for the inbox: a failed read leaves them
// out, never fails the list, and is never shown as 0.
// ============================================================
import "server-only";
import { arrGet, arrMovieIndexes, arrQualityProfileMap } from "@/lib/integrations/clients/arr";
import { cached } from "@/lib/integrations/clients/cache";
import { overseerrTitle } from "@/lib/integrations/clients/overseerr-title";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import type { MediaKind } from "@/lib/types";

/** With fewer 4K titles in the library than this, no size is guessed. */
export const MIN_COMPARABLE = 3;

const TTL_MS = 10 * 60 * 1000;
const UHD_PROFILE = /2160|4k|uhd|ultra/i;

type Arr = "radarr" | "sonarr";

/** A switched-off or unconfigured service is not asked. */
async function on(id: Arr): Promise<boolean> {
  const configs = await getServiceConfigs();
  return configs.some((c) => c.id === id && c.active) && (await getServiceSecret(id)) != null;
}

const average = (values: number[]): number | undefined =>
  values.length >= MIN_COMPARABLE ? values.reduce((a, b) => a + b, 0) / values.length : undefined;

/** The average size of the library's 4K movie files. */
async function movieSize(): Promise<number | undefined> {
  if (!(await on("radarr"))) return undefined;
  const { fileIndex } = await arrMovieIndexes();
  return average([...fileIndex.values()].flatMap((f) => (f.label.startsWith("2160p") && f.sizeBytes ? [f.sizeBytes] : [])));
}

/** The average episode size of the series kept in 4K. */
function episodeSize(): Promise<number | undefined> {
  return cached("requests:episodesize", TTL_MS, async () => {
    if (!(await on("sonarr"))) return undefined;
    type S = { qualityProfileId?: number; seasons?: { statistics?: { episodeFileCount?: number; sizeOnDisk?: number } }[] };
    const [list, profiles] = await Promise.all([arrGet<S[]>("sonarr", "/api/v3/series", 10_000), arrQualityProfileMap("sonarr")]);
    return average(
      list
        .filter((s) => UHD_PROFILE.test(profiles[s.qualityProfileId ?? -1] ?? ""))
        .flatMap((s) => {
          const files = (s.seasons ?? []).reduce((n, x) => n + (x.statistics?.episodeFileCount ?? 0), 0);
          const size = (s.seasons ?? []).reduce((n, x) => n + (x.statistics?.sizeOnDisk ?? 0), 0);
          return files > 0 && size > 0 ? [size / files] : [];
        }),
    );
  });
}

/** What one request is expected to take in 4K; a series counts the episodes of its seasons. */
export async function expectedSize(request: { kind: MediaKind; tmdbId?: number; seasons?: number[] }): Promise<number | undefined> {
  if (request.kind === "movie") return movieSize();
  if (!request.tmdbId || !request.seasons?.length) return undefined;
  const perEpisode = await episodeSize();
  if (!perEpisode) return undefined;
  // The inbox polls; the episode counts hardly ever change.
  const seasons = await cached(`requests:seasons:${request.tmdbId}`, TTL_MS, async () => (await overseerrTitle(request.tmdbId!, "series")).seasons);
  const wanted = seasons.filter((s) => request.seasons!.includes(s.seasonNumber));
  // A season without an episode count would make the size too small.
  if (wanted.length !== request.seasons.length || wanted.some((s) => !s.episodeCount)) return undefined;
  return Math.round(perEpisode * wanted.reduce((n, s) => n + s.episodeCount!, 0));
}

/** Free room where this kind is kept: the roomiest root folder. Only the number leaves here. */
export async function freeSpace(kind: MediaKind): Promise<number | undefined> {
  const id: Arr = kind === "series" ? "sonarr" : "radarr";
  return cached(`requests:free:${id}`, TTL_MS, async () => {
    if (!(await on(id))) return undefined;
    const folders = await arrGet<{ freeSpace?: number; accessible?: boolean }[]>(id, "/api/v3/rootfolder");
    const free = Math.max(0, ...folders.filter((f) => f.accessible !== false).map((f) => f.freeSpace ?? 0));
    return free > 0 ? free : undefined;
  });
}
