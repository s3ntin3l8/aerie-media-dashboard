// ============================================================
// AERIE — what a person can do with a replacement (server-only)
// The caller checks `library` write. Everything is read again.
// ============================================================
import "server-only";
import { runOperation, safeErrorText } from "@/lib/admin/operations";
import { arrQueueAll } from "@/lib/integrations/clients/arrQueueFull";
import { logText } from "@/lib/logText";
import { readHistory, sameId } from "@/lib/media/importHistory";
import { bustMonitoring, findRecord, NotThere, targetName } from "@/lib/media/monitoring";
import type { ReplacementResult } from "@/lib/media/replacementTypes";
import { readNow, seriesSource } from "@/lib/media/replacements/current";
import { downloadSource, importByHand } from "@/lib/media/replacements/import";
import { allowAgain } from "@/lib/media/replacements/monitor";
import { allImported, settleImport } from "@/lib/media/replacements/outcome";
import {
  getRow,
  isRunning,
  MAX_RUNNING,
  overlaps,
  patchRow,
  rowsOfTitle,
  runningRows,
  sameTitle,
  targetOf,
  withRow,
  withStartLock,
  type Row,
} from "@/lib/media/replacements/store";
import type { AppUser } from "@/lib/types";

export const no = (message: string): ReplacementResult => ({ ok: false, message });
export const GONE = no("This has changed in the meantime. Look again.");
export const BUSY = no("Aerie is looking at it right now. Try again in a moment.");

/** A way back to the old version that brought nothing in: what was there before is still the story. */
const nothingCame = (row: Row) => row.state === "failed" || (row.source === "restore" && row.state === "attention" && !row.newFiles);

/** A newer one for the same file, other than one that came to nothing, takes over. */
export const superseded = (row: Row, rows: Row[]) => rows.some((r) => r.id > row.id && !nothingCame(r) && overlaps(r, row));

export const mayRetry = (row: Row, rows: Row[]) =>
  row.source === "release" && row.state === "attention" && Boolean(row.downloadId) && !row.newFiles && !superseded(row, rows);

export const mayAllowUpgrades = (row: Row, rows: Row[]) =>
  row.keep && (row.state === "done" || row.state === "attention") && !superseded(row, rows) && !rows.some((r) => isRunning(r) && sameTitle(r, row));

/** Every old file was found in the recycle bin, and nothing newer is in the way. */
export const mayRestore = (row: Row, rows: Row[]) =>
  (row.state === "done" || row.state === "attention") &&
  row.recycleBin === true &&
  Boolean(row.newFiles?.length) &&
  row.oldFiles.every((f) => f.binPath) &&
  !superseded(row, rows) &&
  !rows.some((r) => isRunning(r) && sameTitle(r, row));

export const parseId = (value: unknown) => (typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null);

export function failure(user: AppUser, e: unknown, fallback: string): ReplacementResult {
  if (e instanceof NotThere) return no(e.message);
  console.warn(`[replacements] ${fallback} ${logText(safeErrorText(e))}`);
  return no(user.role === "admin" ? `${fallback} ${safeErrorText(e)}` : `${fallback} Please try again.`);
}

export async function ownRecord(row: Row) {
  const record = await findRecord(targetOf(row));
  if (record.id !== row.recordId) throw new NotThere("This title was removed and added again since.");
  return record;
}

export async function retryImport(user: AppUser, input: unknown): Promise<ReplacementResult> {
  const id = parseId(input);
  if (!id) return GONE;
  return withStartLock(async () =>
    (await withRow(id, async (): Promise<ReplacementResult> => {
      const row = await getRow(id);
      if (!row || !mayRetry(row, await rowsOfTitle(row.kind, row.externalId))) return GONE;
      const running = await runningRows();
      if (running.some((r) => sameTitle(r, row))) return no("This is already being replaced.");
      if (running.length >= MAX_RUNNING) return no(`${MAX_RUNNING} replacements are running. Wait until one has finished.`);
      try {
        const record = await ownRecord(row);
        const queue = await arrQueueAll(row.serviceId);
        const history = await readHistory(row.serviceId, row.recordId);
        const now = await readNow(targetOf(row), row.recordId, seriesSource(targetOf(row), record));
        const done: ReplacementResult = { ok: true, message: "It was imported in the meantime." };
        if (allImported(row, history)) {
          await settleImport(row, now, history);
          return done;
        }
        const mine = queue.filter((r) => sameId(r.downloadId, row.downloadId!));
        if (mine.length === 0) return no("The download isn't there any more.");
        if (mine.some((r) => (r.sizeleft ?? 0) > 0)) return no("The download hasn't finished yet.");
        const sent = await importByHand(row, downloadSource(row, row.downloadId!), record, now, history, (op, fn) => runOperation(op, fn));
        if (sent === "later") return no("The recycle bin setting couldn't be read. Try again in a moment.");
        return sent === "sent" ? { ok: true, message: "The import started." } : no(row.reason ?? "It couldn't be imported.");
      } catch (e) {
        return failure(user, e, "The import couldn't be started.");
      }
    })) ?? BUSY,
  );
}

export async function allowUpgrades(user: AppUser, input: unknown): Promise<ReplacementResult> {
  const id = parseId(input);
  if (!id) return GONE;
  return withStartLock(async () =>
    (await withRow(id, async (): Promise<ReplacementResult> => {
      const row = await getRow(id);
      const rows = row ? await rowsOfTitle(row.kind, row.externalId) : [];
      if (!row || !mayAllowUpgrades(row, rows)) return GONE;
      const target = targetOf(row);
      try {
        const record = await ownRecord(row);
        await runOperation({ action: "Allow upgrades again", serviceId: row.serviceId, target: targetName(target, record), section: "library" }, () =>
          allowAgain(row, record, row.monitoredBefore),
        );
        for (const other of rows) if (other.keep && (other.state === "done" || other.state === "attention") && overlaps(other, row)) {
          await patchRow(other, { keep: false, updatedAt: other.updatedAt });
        }
        return { ok: true, message: "Upgrades are allowed again." };
      } catch (e) {
        return failure(user, e, "That couldn't be changed.");
      } finally {
        bustMonitoring(target, row.recordId);
      }
    })) ?? BUSY,
  );
}
