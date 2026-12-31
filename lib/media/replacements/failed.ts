// ============================================================
// AERIE — a replacement that came to nothing (server-only)
// Monitoring goes back to what it was. A row that is `failed` with
// `keep` still true is one where that hasn't worked yet.
// ============================================================
import "server-only";
import { runOperationFor, safeErrorText } from "@/lib/admin/operations";
import { logText } from "@/lib/logText";
import { bustMonitoring, findRecord, NotThere, targetName } from "@/lib/media/monitoring";
import { putBack } from "@/lib/media/replacements/monitor";
import { patchRow, targetOf, type Row } from "@/lib/media/replacements/store";

/** False when it has to be tried again. `signal`: from the job, after which nothing is sent. */
export async function restoreFailed(row: Row, signal?: AbortSignal): Promise<boolean> {
  const target = targetOf(row);
  try {
    const record = await findRecord(target);
    // Removed and added again: there is nothing of ours to put back.
    if (record.id === row.recordId) {
      signal?.throwIfAborted();
      await runOperationFor(row.byUserId, { action: "Restore monitoring", serviceId: row.serviceId, target: targetName(target, record) }, () =>
        putBack(row, record, row.monitoredBefore.onFailure ?? row.monitoredBefore),
      );
      bustMonitoring(target, record.id);
    }
  } catch (e) {
    if (!(e instanceof NotThere)) {
      console.warn(`[replacements] monitoring not restored: ${logText(safeErrorText(e))}`);
      return false;
    }
  }
  await patchRow(row, { keep: false });
  return true;
}

export async function settleFailed(row: Row, reason: string, signal?: AbortSignal): Promise<void> {
  await patchRow(row, { state: "failed", reason, keep: true, finishedAt: new Date() });
  await restoreFailed(row, signal);
}

/** A person has to look. */
export async function needsAttention(row: Row, reason: string, more: Partial<Row> = {}): Promise<void> {
  await patchRow(row, { state: "attention", reason, finishedAt: new Date(), ...more });
}
