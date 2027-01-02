// ============================================================
// AERIE — the picture of requested series (server-only)
// Sonarr's series list says nothing about it, and its episode files
// answer for one series at a time. A list doesn't wait long for
// them: what comes too late is there with the next read.
// ============================================================
import "server-only";
import { episodeFiles, keptEpisodeFiles, type EpisodeFile } from "@/lib/media/episodeFiles";

export const FILE_READS = 4;
export const FILE_WAIT_MS = 1_500;

/** The episode files of these series, as far as they are known within the time limit. */
export async function episodeSharpness(ids: number[]): Promise<Map<number, EpisodeFile[]>> {
  const found = new Map<number, EpisodeFile[]>();
  const queue: number[] = [];
  // What is kept is not held up by the reads before it.
  for (const id of ids) {
    const kept = keptEpisodeFiles(id);
    if (kept) found.set(id, kept);
    else queue.push(id);
  }
  // No new read is started once the list has stopped waiting: slow ones would pile up with every read.
  const until = Date.now() + FILE_WAIT_MS;
  const readNext = async (): Promise<void> => {
    for (let id = queue.shift(); id != null && Date.now() < until; id = queue.shift()) {
      try {
        found.set(id, await episodeFiles(id));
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
