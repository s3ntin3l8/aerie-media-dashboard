// ============================================================
// AERIE — the episode files of one series, in short (server-only)
// Sonarr answers for one series at a time. The library and the
// requests both show in which quality a series is here, so they
// share one kept answer.
// ============================================================
import "server-only";
import { cached, peekCached } from "@/lib/integrations/clients/cache";
import { arrGet } from "@/lib/integrations/clients/arr";
import { libraryKey } from "@/lib/media/libraryCache";
import { fileOf, type ArrFile } from "@/lib/media/title";
import { sharpness } from "@/lib/media/titleText";

export interface EpisodeFile {
  season: number;
  /** lines, by the quality Sonarr gave the file; 0 when it doesn't say */
  lines: number;
  /** "4K", "1080p"; undefined when the file doesn't say. */
  sharpness?: string;
}

const TTL_MS = 5 * 60_000;
const TIMEOUT_MS = 30_000;

// Under the library's key, so that a change to Sonarr's files drops it too.
const keyOf = (id: number) => `${libraryKey("sonarr")}files:${id}`;

export const episodeFiles = (id: number): Promise<EpisodeFile[]> =>
  cached(keyOf(id), TTL_MS, async () => {
    const files = await arrGet<(ArrFile & { seasonNumber: number })[]>("sonarr", `/api/v3/episodefile?seriesId=${id}`, TIMEOUT_MS);
    return files.map((f) => ({ season: f.seasonNumber, lines: f.quality?.quality?.resolution ?? 0, sharpness: sharpness(fileOf(f).resolution) }));
  });

/** What is kept, without asking Sonarr. */
export const keptEpisodeFiles = (id: number) => peekCached<EpisodeFile[]>(keyOf(id), TTL_MS);
