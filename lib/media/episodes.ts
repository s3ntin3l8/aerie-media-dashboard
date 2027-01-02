// ============================================================
// AERIE — the episodes of one season, from Sonarr (server-only)
// ============================================================
import "server-only";
import { arrGet } from "@/lib/integrations/clients/arr";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import type { SeasonEpisodes } from "@/lib/media/episodeTypes";
import { fileOf, type ArrFile } from "@/lib/media/title";

const TIMEOUT_MS = 8_000;

interface SonarrEpisode {
  seasonNumber: number;
  episodeNumber: number;
  title?: string;
  overview?: string;
  runtime?: number;
  airDateUtc?: string;
  hasFile?: boolean;
  monitored?: boolean;
  episodeFile?: ArrFile;
}

/** Picture and sound of each file for everyone. `manages` (`library` write) adds its size and score, and what is monitored. */
export async function getSeasonEpisodes(tvdbId: number, season: number, manages: boolean): Promise<SeasonEpisodes> {
  try {
    const configs = await getServiceConfigs();
    if (!configs.some((c) => c.id === "sonarr" && c.active) || (await getServiceSecret("sonarr")) == null) return { episodes: [], ok: false };
    const [series] = await arrGet<{ id: number }[]>("sonarr", `/api/v3/series?tvdbId=${tvdbId}`, TIMEOUT_MS);
    if (!series) return { episodes: [], ok: true };
    const list = await arrGet<SonarrEpisode[]>("sonarr", `/api/v3/episode?seriesId=${series.id}&seasonNumber=${season}&includeEpisodeFile=true`, TIMEOUT_MS);
    return {
      ok: true,
      episodes: list
        .filter((e) => e.seasonNumber === season)
        .map((e) => ({
          season: e.seasonNumber,
          episode: e.episodeNumber,
          title: e.title || undefined,
          overview: e.overview || undefined,
          runtimeMin: e.runtime || undefined,
          airDate: e.airDateUtc,
          hasFile: Boolean(e.hasFile),
          ...(manages ? { monitored: Boolean(e.monitored) } : {}),
          ...(e.episodeFile
            ? { file: { ...fileOf(e.episodeFile), ...(manages ? { sizeBytes: e.episodeFile.size, score: e.episodeFile.customFormatScore } : {}) } }
            : {}),
        }))
        .sort((a, b) => a.episode - b.episode),
    };
  } catch (e) {
    console.warn(`[title] sonarr episodes: ${e instanceof Error ? e.message : String(e)}`);
    return { episodes: [], ok: false };
  }
}
