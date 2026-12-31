// ============================================================
// AERIE — what an import left behind (server-only)
// Worked out from the history and the files as they are now.
// ============================================================
import "server-only";
import { runOperationFor, safeErrorText } from "@/lib/admin/operations";
import { logText } from "@/lib/logText";
import { lossesOf, currentFacts, mergeFacts, missingLanguages } from "@/lib/media/fileFacts";
import { listed } from "@/lib/format";
import { IMPORTED, sameId, type HistoryRecord } from "@/lib/media/importHistory";
import type { FileFacts, LanguageWarning } from "@/lib/media/fileFactTypes";
import type { ReplacedFile } from "@/lib/media/replacementTypes";
import type { FileNow, TitleNow } from "@/lib/media/replacements/current";
import { needsAttention } from "@/lib/media/replacements/failed";
import { setEpisodes } from "@/lib/media/replacements/monitor";
import { episodeIdsOf, patchRow, type Row } from "@/lib/media/replacements/store";

/** mediaInfo can take a moment to appear after an import. */
const MEDIA_INFO_WAIT_MS = 15 * 60_000;

/** The import records of this replacement's download. */
export const importsOf = (row: Row, history: HistoryRecord[], downloadId = row.downloadId) =>
  history.filter((r) => IMPORTED.includes(r.eventType ?? "") && sameId(r.downloadId, downloadId ?? undefined) && r.id > (row.historyAfter ?? 0));

/** Whether everything that was to be replaced was imported from the download. */
export function allImported(row: Row, history: HistoryRecord[]): boolean {
  const imports = importsOf(row, history);
  if (row.kind === "movie") return imports.length > 0;
  const done = new Set(imports.map((r) => r.episodeId));
  return episodeIdsOf(row).every((id) => done.has(id));
}

/** The files now on what was to be replaced. */
const filesNow = (row: Row, now: TitleNow): FileNow[] => {
  if (row.kind === "movie") return now.files;
  const wanted = new Set(episodeIdsOf(row));
  return now.files.filter((f) => f.episodeIds.some((id) => wanted.has(id)));
};

/** Old files whose movie or episodes have no file at all now. */
function missingFiles(row: Row, now: TitleNow) {
  const filled = new Set(now.files.flatMap((f) => f.episodeIds));
  return row.oldFiles.filter((old) => (row.kind === "movie" ? now.files.length === 0 : old.episodeIds.some((id) => !filled.has(id))));
}

/** Whether exactly the old files are still where they were. */
export function oldUntouched(row: Row, now: TitleNow): boolean {
  const there = new Set(now.files.map((f) => f.fileId));
  return row.oldFiles.every((f) => there.has(f.fileId));
}

/** What to say when the import didn't happen, or not all of it. */
export function importFailedText(row: Row, now: TitleNow): string {
  const missing = missingFiles(row, now);
  if (missing.length === 0) {
    const old = new Set(row.oldFiles.map((f) => f.fileId));
    return filesNow(row, now).some((f) => !old.has(f.fileId))
      ? "Not every episode was imported."
      : "The import didn't work. The old file is still there.";
  }
  if (row.recycleBin === true) {
    return `The old file is in the recycle bin and has to be restored: ${missing.map((f) => f.name).join(", ")}`;
  }
  if (row.recycleBin === false) return "The old file is gone, and the new one isn't in the library yet";
  return "The old file may be gone, and the new one isn't in the library yet. It couldn't be checked whether there is a recycle bin.";
}

/**
 * Episodes the download brought although they had no file are turned off too, so that nothing
 * replaces them. Only where the season was left on. A failure is noted for the job to try again.
 */
export async function turnOffBrought(row: Row, now: TitleNow, history: HistoryRecord[]): Promise<void> {
  const before = row.monitoredBefore;
  if (!before.seasonLeft || !row.keep) return;
  const replaced = new Set(before.allEpisodeIds);
  const came = new Set(importsOf(row, history).map((r) => r.episodeId));
  const ids = now.episodes.filter((e) => !replaced.has(e.id) && came.has(e.id) && e.monitored).map((e) => e.id);
  // updatedAt says since when the details of a new file are waited for.
  const note = (more: Partial<Row["monitoredBefore"]>) => patchRow(row, { monitoredBefore: { ...before, ...more }, updatedAt: row.updatedAt });
  if (ids.length === 0) {
    if (before.broughtPending) await note({ broughtPending: false });
    return;
  }
  try {
    await runOperationFor(row.byUserId, { action: "Stop monitoring new episodes", serviceId: row.serviceId, target: row.title }, () =>
      setEpisodes(ids, false),
    );
  } catch (e) {
    console.warn(`[replacements] new episodes still monitored: ${logText(safeErrorText(e))}`);
    await note({ broughtPending: true });
    return;
  }
  await note({ broughtOff: [...(before.broughtOff ?? []), ...ids], broughtPending: false });
}

/**
 * The import happened: compare what came with what was there. Leaves the row in `importing` while
 * the details of a new file aren't there yet.
 */
export async function settleImport(row: Row, now: TitleNow, history: HistoryRecord[]): Promise<void> {
  await compare(row, now);
  if (row.state !== "importing") await turnOffBrought(row, now, history);
}

/** Whether each of the files brought back is where it belongs, by size, and none of the replaced ones. */
export function broughtBack(row: Row, back: ReplacedFile[], now: TitleNow): boolean {
  const replaced = new Set(row.oldFiles.map((f) => f.fileId));
  if (now.files.some((f) => replaced.has(f.fileId))) return false;
  return back.every((old) =>
    now.files.some((f) => f.sizeBytes === old.sizeBytes && old.episodeIds.every((id) => f.episodeIds.includes(id))),
  );
}

/** What to say when the old version didn't come back, or not all of it. */
export function restoreFailedText(row: Row, back: ReplacedFile[], now: TitleNow): string {
  if (missingFiles(row, now).length > 0) {
    const names = [...row.oldFiles, ...back].map((f) => f.name).join(", ");
    return `Not every file is in the library now. What is missing should be in the recycle bin and has to be restored: ${names}`;
  }
  return oldUntouched(row, now)
    ? "It didn’t work. The file here is as it was, and the old version is still in the recycle bin."
    : "The files here aren’t as expected. Look at them before changing anything.";
}

/** The old version is in the library again. No comparison: the person chose it. */
export async function settleRestore(row: Row, now: TitleNow): Promise<void> {
  const files = filesNow(row, now);
  const unread = files.some((f) => !f.media.mediaInfo);
  if (unread && Date.now() - row.updatedAt.getTime() < MEDIA_INFO_WAIT_MS) return;
  const newFiles = files.map((f) => ({ fileId: f.fileId, facts: currentFacts([f.media]) }));
  if (unread) return needsAttention(row, "The details of the file can't be read", { newFiles });
  await patchRow(row, { state: "done", reason: null, newFiles, finishedAt: new Date() });
}

/** A language that went, or that can't be checked, and that the person wasn't warned of. */
function unwarned(before: FileFacts, next: FileFacts, warned: LanguageWarning | null): string[] {
  if (before.audioLanguages === "unknown") return [];
  if (next.audioLanguages === "unknown") return warned?.releaseUnknown ? [] : ["The languages of the new file can't be read"];
  const lost = missingLanguages(missingLanguages(before.audioLanguages, next.audioLanguages), warned?.lost ?? []);
  return lost.length > 0 ? [`The new file has no ${listed(lost)} sound`] : [];
}

async function compare(row: Row, now: TitleNow): Promise<void> {
  if (row.state !== "importing") await patchRow(row, { state: "importing", reason: null, finishedAt: null });
  const files = filesNow(row, now);
  if (missingFiles(row, now).length > 0) return needsAttention(row, importFailedText(row, now));
  const old = new Set(row.oldFiles.map((f) => f.fileId));
  if (files.some((f) => old.has(f.fileId))) {
    return needsAttention(row, row.kind === "movie" ? "The old file is still there." : "Some episodes still have the old file.");
  }

  if (files.some((f) => !f.media.mediaInfo)) {
    // updatedAt is left alone while waiting, so it says since when.
    if (Date.now() - row.updatedAt.getTime() < MEDIA_INFO_WAIT_MS) return;
    return needsAttention(row, "The details of the new file can't be read", {
      newFiles: files.map((f) => ({ fileId: f.fileId, facts: currentFacts([f.media]) })),
    });
  }

  const newFiles = files.map((f) => ({ fileId: f.fileId, facts: currentFacts([f.media]) }));
  const losses = files.flatMap((f, i) => {
    const before = row.oldFiles.filter((o) => row.kind === "movie" || o.episodeIds.some((id) => f.episodeIds.includes(id)));
    const old = mergeFacts(before.map((o) => o.facts));
    return [...lossesOf(old, newFiles[i].facts).map((l) => l.file), ...unwarned(old, newFiles[i].facts, row.languageWarnings)];
  });
  if (losses.length > 0) return needsAttention(row, [...new Set(losses)].join(". "), { newFiles });
  await patchRow(row, { state: "done", reason: null, newFiles, finishedAt: new Date() });
}
