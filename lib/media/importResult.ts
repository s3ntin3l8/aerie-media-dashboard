// ============================================================
// AERIE — did a finished import by hand work? (server-only)
// The queue may be old, so its problem only counts when the
// history has no import event for what was chosen.
// ============================================================
import "server-only";
import { arrQueueAll } from "@/lib/integrations/clients/arrQueueFull";
import { toItems } from "@/lib/media/downloads";
import { IMPORTED, readHistory, sameId } from "@/lib/media/importHistory";
import { markImported } from "@/lib/media/importedRecords";
import type { StartedImport } from "@/lib/media/manualImport";
import type { ArrId } from "@/lib/media/monitoring";

/**
 * Whether the download is still stuck. Undefined when the history wasn't read before the command, so an
 * earlier import event couldn't be told from this one. Throws when the queue or the history can't be read.
 */
export async function stillStuck(serviceId: ArrId, { downloadId, chosen, allFiles }: StartedImport): Promise<boolean | undefined> {
  const records = (await arrQueueAll(serviceId)).filter((r) => r.downloadId === downloadId);
  const problems = () => records.filter((r) => toItems(serviceId, [r])[0].state === "attention");
  if (problems().length === 0) return false;
  if (chosen.some((c) => c.after === undefined)) return undefined;

  const histories = new Map(
    await Promise.all(
      [...new Set(chosen.map((c) => c.recordId))].map(async (id) => [id, await readHistory(serviceId, id)] as const),
    ),
  );
  // One entry per chosen movie or episode.
  const wanted = chosen.flatMap(({ recordId, episodeIds, after }) =>
    (episodeIds ?? [undefined]).map((episodeId) => ({
      episodeId,
      done: histories.get(recordId)!.some(
        (h) =>
          IMPORTED.includes(h.eventType ?? "") &&
          sameId(h.downloadId, downloadId) &&
          h.id > after! &&
          (episodeId === undefined || h.episodeId === episodeId),
      ),
    })),
  );
  const done = wanted.filter((w) => w.done);
  if (done.length === 0) return true;

  // Every file of the download arrived: nothing of it is left to do. A movie's record can't be
  // split, so after a partial choice it stays; a series' records go episode by episode.
  const whole = allFiles && done.length === wanted.length;
  const episodes = new Set(done.map((w) => w.episodeId));
  if (whole) markImported(serviceId, records);
  else if (serviceId === "sonarr") markImported(serviceId, records.filter((r) => episodes.has(r.episodeId ?? r.episode?.id)));
  // Stuck only if something that was chosen is still there with its problem.
  const asked = new Set(wanted.map((w) => w.episodeId));
  return problems().some((r) => asked.has(r.episodeId ?? r.episode?.id));
}
