// ============================================================
// AERIE — the picture of requested series (server-only)
// Sonarr's series list says nothing about it, and its episode files
// answer for one series at a time. A list doesn't wait long for
// them: what comes too late is there with the next read.
// ============================================================
import "server-only";
import { cached, peekCached } from "@/lib/integrations/clients/cache";
import { arrGet } from "@/lib/integrations/clients/arr";
import { libraryKey } from "@/lib/media/libraryCache";
import { fileOf, type ArrFile } from "@/lib/media/title";
import { sharpness } from "@/lib/media/titleText";

export interface EpisodeSharpness {
  season: number;
  /** "4K", "1080p"; undefined when the file doesn't say. */
  sharpness?: string;
}

const TTL_MS = 5 * 60_000;
const TIMEOUT_MS = 10_000;
export const FILE_READS = 4;
export const FILE_WAIT_MS = 1_500;

// Under the library's key, so that a change to Sonarr's files drops it too.
const keyOf = (id: number) => `${libraryKey("sonarr")}request-files:${id}`;

const read = (id: number) =>
  cached(keyOf(id), TTL_MS, async () => {
    const files = await arrGet<(ArrFile & { seasonNumber: number })[]>("sonarr", `/api/v3/episodefile?seriesId=${id}`, TIMEOUT_MS);
    return files.map<EpisodeSharpness>((f) => ({ season: f.seasonNumber, sharpness: sharpness(fileOf(f).resolution) }));
  });

/** The episode files of these series, as far as they are known within the time limit. */
export async function episodeSharpness(ids: number[]): Promise<Map<number, EpisodeSharpness[]>> {
  const found = new Map<number, EpisodeSharpness[]>();
  const queue: number[] = [];
  // What is kept is not held up by the reads before it.
  for (const id of ids) {
    const kept = peekCached<EpisodeSharpness[]>(keyOf(id), TTL_MS);
    if (kept) found.set(id, kept);
    else queue.push(id);
  }
  // No new read is started once the list has stopped waiting: slow ones would pile up with every read.
  const until = Date.now() + FILE_WAIT_MS;
  const readNext = async (): Promise<void> => {
    for (let id = queue.shift(); id != null && Date.now() < until; id = queue.shift()) {
      try {
        found.set(id, await read(id));
      } catch (e) {
        console.warn(`[requests] ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(Array.from({ length: FILE_READS }, readNext)),
    new Promise((done) => {
      timer = setTimeout(done, FILE_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
  return new Map(found);
}
