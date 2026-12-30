// ============================================================
// AERIE — what a file can be matched to (server-only)
// Titles already in Radarr or Sonarr, and a season's episodes.
// Callers check `downloads` write.
// ============================================================
import "server-only";
import { arrGet } from "@/lib/integrations/clients/arr";
import { cached } from "@/lib/integrations/clients/cache";
import { findRecord } from "@/lib/media/monitoring";
import type { ImportEpisode, ImportTitle } from "@/lib/media/importTypes";

const MAX_RESULTS = 20;
const TIMEOUT_MS = 15_000;

interface ArrTitle {
  tmdbId?: number;
  tvdbId?: number;
  title?: string;
  year?: number;
  seasons?: { seasonNumber: number }[];
}

const plain = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

async function allTitles(serviceId: "radarr" | "sonarr"): Promise<ImportTitle[]> {
  return cached(`importtitles:${serviceId}`, 60_000, async () => {
    const movie = serviceId === "radarr";
    const list = await arrGet<ArrTitle[]>(serviceId, movie ? "/api/v3/movie" : "/api/v3/series", TIMEOUT_MS);
    return list
      .filter((t) => t.title && (movie ? t.tmdbId : t.tvdbId))
      .map((t) => ({
        ...(movie ? { tmdbId: t.tmdbId } : { tvdbId: t.tvdbId, seasons: t.seasons?.map((s) => s.seasonNumber).sort((a, b) => a - b) }),
        title: t.title!,
        year: t.year || undefined,
      }));
  });
}

/** Titles containing the text; the ones starting with it first. */
export async function searchImportTitles(serviceId: "radarr" | "sonarr", query: string): Promise<ImportTitle[]> {
  const needle = plain(query);
  if (!needle) return [];
  const found = (await allTitles(serviceId)).filter((t) => plain(t.title).includes(needle));
  const starts = (t: ImportTitle) => (plain(t.title).startsWith(needle) ? 0 : 1);
  return found.sort((a, b) => starts(a) - starts(b) || a.title.localeCompare(b.title)).slice(0, MAX_RESULTS);
}

export async function importEpisodes(tvdbId: number, season: number): Promise<ImportEpisode[]> {
  const series = await findRecord({ kind: "series", tvdbId });
  const list = await arrGet<{ seasonNumber: number; episodeNumber: number; title?: string; hasFile?: boolean }[]>(
    "sonarr",
    `/api/v3/episode?seriesId=${series.id}&seasonNumber=${season}`,
    TIMEOUT_MS,
  );
  return list
    .filter((e) => e.seasonNumber === season)
    .map((e) => ({ number: e.episodeNumber, title: e.title || undefined, hasFile: e.hasFile === true }))
    .sort((a, b) => a.number - b.number);
}
