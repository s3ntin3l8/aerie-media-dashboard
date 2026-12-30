// ============================================================
// AERIE — one look at every running replacement (server-only)
// Never grabs, and never sends a second import. The queue is read
// before the history, so that an import in between isn't taken for
// a download that vanished.
// ============================================================
import "server-only";
import { runOperationFor, safeErrorText } from "@/lib/admin/operations";
import { arrGet } from "@/lib/integrations/clients/arr";
import { arrQueueAll, type ArrQueueEntry } from "@/lib/integrations/clients/arrQueueFull";
import { IntegrationError } from "@/lib/integrations/http";
import { logText } from "@/lib/logText";
import { GONE_AFTER_MS, newDownload, stateOfDownload } from "@/lib/media/downloadFollow";
import { readHistory, sameId, type HistoryRecord } from "@/lib/media/importHistory";
import { findRecord, NotThere, type TitleRecord } from "@/lib/media/monitoring";
import { readNow, type TitleNow } from "@/lib/media/replacements/current";
import { needsAttention, restoreFailed, settleFailed } from "@/lib/media/replacements/failed";
import { downloadSource, importByHand } from "@/lib/media/replacements/import";
import { allImported, importFailedText, oldUntouched, settleImport, turnOffBrought } from "@/lib/media/replacements/outcome";
import {
  episodeIdsOf,
  broughtWaits,
  getRow,
  isRunning,
  patchRow,
  pendingRows,
  runningRows,
  targetOf,
  unrestoredRows,
  withRow,
  type Row,
} from "@/lib/media/replacements/store";

/** An import without a known command is given this long to show up. */
const UNKNOWN_IMPORT_MS = 10 * 60_000;
/** A command that still runs after this is a person's business. */
const LONG_IMPORT_MS = 60 * 60_000;

/** Waiting for someone, not for the download: Radarr and Sonarr gave up on their own import. */
const stuck = (r: ArrQueueEntry) =>
  r.trackedDownloadState === "importBlocked" ||
  r.trackedDownloadState === "importFailed" ||
  (r.trackedDownloadState === "importPending" && (r.trackedDownloadStatus === "warning" || r.trackedDownloadStatus === "error"));

/** A download of the same title that Radarr or Sonarr grabbed after ours. */
const grabbedSince = (row: Row, history: HistoryRecord[], downloadId: string) => {
  const ids = episodeIdsOf(row);
  return history.some(
    (r) =>
      r.eventType === "grabbed" &&
      r.id > (row.historyAfter ?? 0) &&
      !sameId(r.downloadId, downloadId) &&
      (ids.length === 0 || ids.includes(r.episodeId ?? -1)),
  );
};

async function downloading(row: Row, record: TitleRecord, signal: AbortSignal): Promise<void> {
  const queue = await arrQueueAll(row.serviceId);
  const history = await readHistory(row.serviceId, row.recordId);
  const now = await readNow(targetOf(row), row.recordId);
  signal.throwIfAborted();
  const episodeIds = episodeIdsOf(row);

  const downloadId =
    row.downloadId ?? newDownload(history, { title: row.releaseTitle, after: row.historyAfter ?? undefined, at: row.createdAt.getTime(), episodeIds });
  if (!downloadId) {
    if (Date.now() - row.createdAt.getTime() <= GONE_AFTER_MS) return;
    return oldUntouched(row, now)
      ? settleFailed(row, "The download never showed up. The old file is as it was.", signal)
      : needsAttention(row, "The file here has changed, and Aerie couldn't find the download.");
  }
  if (!row.downloadId) await patchRow(row, { downloadId });

  const mine = queue.filter((r) => sameId(r.downloadId, downloadId));
  // Imported without help, or by someone under Downloads: that is a success, not something to repeat.
  if (allImported(row, history)) {
    // Where episodes without a file may still be coming with it, wait until it is over.
    if (row.monitoredBefore.seasonLeft && mine.some((r) => r.trackedDownloadState === "importing")) return;
    return settleImport(row, now, history);
  }

  // While it is in the queue, `updatedAt` says when it was last seen.
  if (mine.length > 0) await patchRow(row, {});
  const followed = stateOfDownload({ at: row.updatedAt.getTime(), episodeIds }, downloadId, queue, history, Date.now());
  if (!followed) return;

  if (followed.state === "coming") {
    if (mine.some(stuck)) return needsAttention(row, "It couldn't be imported by itself. Look at it under Downloads.");
    return;
  }
  if (followed.state === "failed") {
    const also = grabbedSince(row, history, downloadId) ? " Another download was started by itself, and it may replace the file." : "";
    return oldUntouched(row, now)
      ? settleFailed(row, `The download failed or was removed. The old file is as it was.${also}`, signal)
      : needsAttention(row, `The download failed, and the file here has changed.${also}`);
  }
  // Nothing is left to do in the queue, yet not everything arrived.
  if (followed.state === "replaced") return needsAttention(row, importFailedText(row, now));

  await importByHand(row, downloadSource(row, downloadId), record, now, history, (op, fn) => runOperationFor(row.byUserId, op, fn), signal);
}

/** Whether the import command is over; a command that is no longer listed is. */
async function commandOver(row: Row): Promise<boolean> {
  try {
    const command = await arrGet<{ status?: string }>(row.serviceId, `/api/v3/command/${row.importCommandId}`, 8_000);
    return !["queued", "started"].includes(command?.status ?? "");
  } catch (e) {
    if (e instanceof IntegrationError && e.status === 404) return true;
    throw e;
  }
}

async function importing(row: Row, signal: AbortSignal): Promise<void> {
  // The command first: once it is over, the history read after it has what it did.
  const over = row.importCommandId ? await commandOver(row) : null;
  const history = await readHistory(row.serviceId, row.recordId);
  const now: TitleNow = await readNow(targetOf(row), row.recordId);
  signal.throwIfAborted();
  const since = Date.now() - (row.importSentAt?.getTime() ?? 0);
  if (allImported(row, history)) {
    if (row.monitoredBefore.seasonLeft && over === false && since < LONG_IMPORT_MS) return;
    return settleImport(row, now, history);
  }
  if (over === false && since < LONG_IMPORT_MS) return;
  if (over === null && row.importSentAt && since < UNKNOWN_IMPORT_MS) return;
  await needsAttention(row, importFailedText(row, now));
  await turnOffBrought(row, now, history);
}

/** New episodes that couldn't be turned off after the import. */
async function brought(row: Row, signal: AbortSignal): Promise<void> {
  const target = targetOf(row);
  const record = await findRecord(target);
  if (record.id !== row.recordId) return;
  const history = await readHistory(row.serviceId, row.recordId);
  const now = await readNow(target, row.recordId);
  signal.throwIfAborted();
  await turnOffBrought(row, now, history);
}

async function look(row: Row, signal: AbortSignal): Promise<void> {
  if (row.state === "failed") {
    await restoreFailed(row, signal);
    return;
  }
  if (!isRunning(row)) return brought(row, signal);
  let record: TitleRecord | undefined;
  try {
    record = await findRecord(targetOf(row));
  } catch (e) {
    if (!(e instanceof NotThere)) throw e;
  }
  if (record?.id !== row.recordId) {
    return needsAttention(row, "The title was removed from the library in the meantime.", { keep: false });
  }
  await (row.state === "importing" ? importing(row, signal) : downloading(row, record, signal));
}

export async function followReplacements(signal: AbortSignal): Promise<void> {
  // Restores of the old files (source `restore`) are followed by their own code.
  const rows = [...(await runningRows()), ...(await unrestoredRows()), ...(await pendingRows())].filter((r) => r.source === "release");
  await Promise.all(
    rows.map(({ id }) =>
      withRow(id, async () => {
        // Read again under the lock: an action may have changed it since.
        const row = await getRow(id);
        if (!row || signal.aborted || !(isRunning(row) || (row.state === "failed" && row.keep) || broughtWaits(row))) return;
        try {
          await look(row, signal);
        } catch (e) {
          console.warn(`[replacements] #${id}: ${logText(safeErrorText(e))}`);
        }
      }),
    ),
  );
}
