// ============================================================
// AERIE — importing a chosen release by hand (server-only)
// Only when a lower score or quality rank is the only objection.
// The files come from a source, so that another one (a folder) can
// use the same checks.
// ============================================================
import "server-only";
import { safeErrorText, type Operation } from "@/lib/admin/operations";
import { IntegrationError } from "@/lib/integrations/http";
import { logText } from "@/lib/logText";
import { NOT_BETTER } from "@/lib/media/downloadFollow";
import type { HistoryRecord } from "@/lib/media/importHistory";
import type { ImportCandidate, ImportChoice } from "@/lib/media/importTypes";
import { FilesChanged, listImportCandidates, runManualImport } from "@/lib/media/manualImport";
import { bustMonitoring, targetName, type TitleRecord } from "@/lib/media/monitoring";
import { recycleBinPath } from "@/lib/media/recycleBin";
import type { TitleNow } from "@/lib/media/replacements/current";
import { needsAttention } from "@/lib/media/replacements/failed";
import { importsOf } from "@/lib/media/replacements/outcome";
import { episodeIdsOf, patchRow, targetOf, type Row } from "@/lib/media/replacements/store";

export interface FileSource {
  list(): Promise<ImportCandidate[]>;
  /** Returns the command id. */
  send(choices: ImportChoice[]): Promise<number>;
}

export const downloadSource = (row: Row, downloadId: string): FileSource => ({
  list: () => listImportCandidates(row.serviceId, downloadId),
  send: (choices) => runManualImport(row.serviceId, downloadId, choices),
});

/** How the import is recorded: under the session, or for the person who started it. */
export type Recorder = (op: Operation, fn: () => Promise<number>) => Promise<number>;

/** An objection in words that may be shown: one that names a folder or an address is left out. */
const objection = (text: string) =>
  /[\\/][^\s\\/]+[\\/]|[a-z]:\\|\[url\]/i.test(safeErrorText(text))
    ? "It wasn't imported. Look at it under Downloads."
    : `It wasn't imported: ${safeErrorText(text)}`;

const CHANGED = "The file here has changed since the start, so nothing was imported.";

/** The files to import, or why none may be. */
export function judgeFiles(row: Row, candidates: ImportCandidate[], now: TitleNow, history: HistoryRecord[]): { choices: ImportChoice[] } | { problem: string } {
  const doneIds = new Set(importsOf(row, history).map((r) => r.episodeId));
  const done = new Set(now.episodes.filter((e) => doneIds.has(e.id)).map((e) => e.number));

  // Whatever is on these episodes now is the old file, or came from this download.
  const old = new Set(row.oldFiles.map((f) => f.fileId));
  const wanted = new Set(episodeIdsOf(row));
  const foreign = now.files.some(
    (f) => !old.has(f.fileId) && (row.kind === "movie" || f.episodeIds.some((id) => wanted.has(id) && !doneIds.has(id))),
  );
  if (foreign) return { problem: CHANGED };

  const needed = new Set(now.episodes.filter((e) => wanted.has(e.id)).map((e) => e.number));
  if (needed.size < wanted.size) return { problem: "An episode is no longer listed." };
  const choices: ImportChoice[] = [];
  const covered = new Set(done);
  for (const file of candidates) {
    const match = file.match;
    // Left over from a partial import: nothing to do with it.
    if (match?.kind === "series" && match.season === row.season && match.episodes?.every((e) => done.has(e))) continue;
    const other = file.warnings.filter((w) => !NOT_BETTER.test(w));
    if (other.length > 0) return { problem: objection(other[0]) };
    const same =
      row.kind === "movie"
        ? match?.kind === "movie" && match.tmdbId === row.externalId
        : match?.kind === "series" && match.tvdbId === row.externalId && match.season === row.season && Boolean(match.episodes) &&
          (!row.episodes || match.episodes!.every((e) => row.episodes!.includes(e)));
    if (!same) return { problem: "A file in the download doesn't belong to what was to be replaced." };
    if (match?.kind === "series") match.episodes!.forEach((e) => covered.add(e));
    choices.push({ index: file.index, path: file.path, match: match! });
  }
  if (choices.length === 0) return { problem: "There is no file in the download to import." };
  if (row.kind === "movie" && choices.length > 1) return { problem: "The download has more than one file for the movie." };
  if ([...needed].some((e) => !covered.has(e))) return { problem: "The download doesn't hold every episode that would be replaced." };
  return { choices };
}

export type Imported = "sent" | "later" | "attention";

/**
 * Check the files and send the import, once: `importSentAt` is written before the command, and a
 * row that has it never gets a second one from the job.
 */
export async function importByHand(
  row: Row,
  source: FileSource,
  record: TitleRecord,
  now: TitleNow,
  history: HistoryRecord[],
  run: Recorder,
  signal?: AbortSignal,
): Promise<Imported> {
  if (row.recycleBin === true) {
    const path = await recycleBinPath(row.serviceId);
    if (path === null) return "later";
    if (path === "") {
      await needsAttention(row, "There was a recycle bin at the start, and there is none now, so nothing was imported.");
      return "attention";
    }
  }
  const candidates = await source.list();
  // Listing takes a while: a job that is out of time writes nothing more.
  signal?.throwIfAborted();
  const judged = judgeFiles(row, candidates, now, history);
  if ("problem" in judged) {
    await needsAttention(row, judged.problem);
    return "attention";
  }
  await patchRow(row, { state: "importing", reason: null, finishedAt: null, importSentAt: new Date(), importCommandId: null });
  const target = targetOf(row);
  try {
    const commandId = await run(
      { action: "Import replacement", serviceId: row.serviceId, target: targetName(target, record), section: "library" },
      () => source.send(judged.choices),
    );
    await patchRow(row, { importCommandId: commandId });
  } catch (e) {
    console.warn(`[replacements] import: ${logText(safeErrorText(e))}`);
    const refused = e instanceof FilesChanged || (e instanceof IntegrationError && e.status !== undefined && e.status >= 400 && e.status < 500);
    // Otherwise it may have been sent: the next look says.
    if (refused) {
      await needsAttention(row, "The import was refused. The old file is still there.");
      return "attention";
    }
  } finally {
    bustMonitoring(target, record.id);
  }
  return "sent";
}
