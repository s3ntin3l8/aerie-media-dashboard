// ============================================================
// AERIE — bring the old files back from the recycle bin (server-only)
// The caller checks `library` write and names a replacement by its
// id; every path comes from the database and is read again. The
// new row is followed by the job like a replacement, and its
// `oldFiles` are the ones being replaced now.
// ============================================================
import "server-only";
import { runOperation, safeErrorText } from "@/lib/admin/operations";
import { IntegrationError } from "@/lib/integrations/http";
import { logText } from "@/lib/logText";
import { currentFacts } from "@/lib/media/fileFacts";
import { readHistory } from "@/lib/media/importHistory";
import { FilesChanged, readFiles, sendImport, type ArrImportItem } from "@/lib/media/manualImport";
import { bustMonitoring, targetName } from "@/lib/media/monitoring";
import { NOT_BETTER } from "@/lib/media/downloadFollow";
import { recycleBinPath } from "@/lib/media/recycleBin";
import type { MonitoredBefore, ReplacedFile, ReplacementResult } from "@/lib/media/replacementTypes";
import { binInTitle, isInside, isOldName, otherTitle, parentOf, titleFolder } from "@/lib/media/replacements/bin";
import { readNow, type FileNow, type TitleNow } from "@/lib/media/replacements/current";
import { settleFailed } from "@/lib/media/replacements/failed";
import { monitoredOf, turnOff } from "@/lib/media/replacements/monitor";
import { BUSY, failure, GONE, mayRestore, no, ownRecord, parseId } from "@/lib/media/replacements/person";
import {
  addRow,
  getRow,
  MAX_RUNNING,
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

const CHANGED = "The file here has changed since, so nothing was brought back.";
const UNREAD = "The recycle bin couldn’t be read, so nothing was brought back. Try again in a moment.";
const LIST_TIMEOUT_MS = 15_000;
/** Objections that only mean Radarr or Sonarr couldn't tell what a file is. */
const UNTOLD = /^(unknown (movie|series)|episodes? not selected|unable to (parse|determine)|invalid season or episode)/i;

const episodesOf = (files: { episodeIds: number[] }[]) => new Set(files.flatMap((f) => f.episodeIds));

/** The files now on what `row` put there: exactly those, holding nothing the old ones don't. */
function currentFiles(row: Row, now: TitleNow): FileNow[] | null {
  const put = new Set(row.newFiles!.map((f) => f.fileId));
  const wanted = episodesOf(row.oldFiles);
  const there = row.kind === "movie" ? now.files : now.files.filter((f) => f.episodeIds.some((id) => wanted.has(id)));
  if (there.length !== put.size || !there.every((f) => put.has(f.fileId))) return null;
  // A file with an episode more would take that one along.
  return there.every((f) => f.episodeIds.every((id) => wanted.has(id))) ? there : null;
}

/** Why one of the listed files may not be imported, or null. */
function objection(row: Row, old: ReplacedFile, item: ArrImportItem, bin: string): string | null {
  if (otherTitle(row, old, item)) return "The file in the recycle bin is taken for another title, so nothing was brought back.";
  const assigned = row.kind === "movie" ? item.movie : item.series && item.episodes?.length;
  const other = (item.rejections ?? [])
    .map((r) => r.reason ?? "")
    .filter((r) => r && !NOT_BETTER.test(r) && !(!assigned && UNTOLD.test(r)));
  if (other.length === 0) return null;
  const text = safeErrorText(other[0]);
  // One that names a folder or an address is left out.
  return text.includes(bin) || /[\\/][^\s\\/]+[\\/]|[a-z]:\\|\[url\]/i.test(text)
    ? "It can’t be imported, so nothing was brought back."
    : `It wasn’t brought back: ${text}`;
}

type Found = { files: { file: ArrImportItem; old: ReplacedFile }[] } | { problem: string; gone?: ReplacedFile[] };

/** Every old file, read again where it was found: the same path, name and size, inside today's bin. */
async function readBin(row: Row, bin: string): Promise<Found> {
  if (row.oldFiles.some((f) => f.binRoot !== bin || !isInside(f.binPath!, bin))) {
    return { problem: "The recycle bin setting has changed since, so nothing was brought back." };
  }
  if (binInTitle(bin, await titleFolder(row))) return { problem: "The recycle bin is inside the title’s folder, so nothing was brought back." };
  const items: ArrImportItem[] = [];
  try {
    for (const folder of new Set(row.oldFiles.map((f) => parentOf(f.binPath!)))) {
      items.push(...(await readFiles(row.serviceId, { folder }, LIST_TIMEOUT_MS)));
    }
  } catch (e) {
    const status = e instanceof IntegrationError && e.status ? ` (HTTP ${e.status})` : "";
    console.warn(`[replacements] #${row.id}: the recycle bin wasn't listed${status}`);
    return { problem: UNREAD };
  }
  const files: { file: ArrImportItem; old: ReplacedFile }[] = [];
  const gone: ReplacedFile[] = [];
  for (const old of row.oldFiles) {
    const file = items.find((i) => i.path === old.binPath);
    if (!file || file.size !== old.sizeBytes || !isOldName(file.path.split(/[\\/]/).pop()!, old.name)) {
      gone.push(old);
      continue;
    }
    const problem = objection(row, old, file, bin);
    if (problem) return { problem };
    files.push({ file, old });
  }
  return gone.length > 0 ? { problem: "The old version isn’t in the recycle bin any more.", gone } : { files };
}

/** The path is forgotten, so that the button goes. */
const forget = (row: Row, gone: ReplacedFile[]) =>
  patchRow(row, {
    updatedAt: row.updatedAt,
    oldFiles: row.oldFiles.map((f) => (gone.includes(f) ? { ...f, binPath: undefined, binRoot: undefined, binGone: true } : f)),
  });

/**
 * What "Allow upgrades again" goes back to is what was there before the first replacement, as long
 * as monitoring is still off for it. A failure puts back what is there now.
 */
function monitoredFor(from: Row, now: TitleNow, files: FileNow[]): MonitoredBefore {
  const current = monitoredOf(now, files, !from.episodes);
  if (!from.keep) return current;
  return { ...from.monitoredBefore, broughtPending: undefined, onFailure: current };
}

async function start(user: AppUser, from: Row): Promise<ReplacementResult> {
  const record = await ownRecord(from);
  const bin = await recycleBinPath(from.serviceId);
  if (bin === null) return no("The recycle bin setting couldn’t be read, so nothing was brought back. Try again in a moment.");
  if (bin === "") return no("There is no recycle bin now, so the file here couldn’t be kept. Nothing was changed.");

  const target = targetOf(from);
  const now = await readNow(target, record.id, record.source);
  const current = currentFiles(from, now);
  if (!current) return no(CHANGED);
  const found = await readBin(from, bin);
  if ("problem" in found) {
    if (found.gone) await forget(from, found.gone);
    return no(found.problem);
  }
  const history = await readHistory(from.serviceId, record.id);
  const at = new Date();
  const row = await addRow({
    source: "restore",
    restoreOf: from.id,
    kind: from.kind,
    externalId: from.externalId,
    title: record.title,
    season: from.season,
    episodes: from.episodes,
    serviceId: from.serviceId,
    recordId: record.id,
    oldFiles: current.map((f) => ({
      fileId: f.fileId,
      episodeIds: f.episodeIds,
      name: f.name,
      sizeBytes: f.sizeBytes,
      facts: currentFacts([f.media]),
      ...(f.score === undefined ? {} : { score: f.score }),
    })),
    releaseTitle: from.oldFiles.map((f) => f.name).join(", "),
    releaseSize: from.oldFiles.reduce((sum, f) => sum + f.sizeBytes, 0),
    historyAfter: history.reduce((max, h) => Math.max(max, h.id), 0),
    state: "importing",
    recycleBin: true,
    monitoredBefore: monitoredFor(from, now, current),
    byUserId: user.id,
    createdAt: at,
    updatedAt: at,
  });

  // Taken before anything is awaited, so the job can't see it unsent and give it up.
  return (await withRow(row.id, async (): Promise<ReplacementResult> => {
    const service = from.serviceId;
    let sending = false;
    try {
      const commandId = await runOperation(
        { action: "Bring back old version", serviceId: service, target: targetName(target, record), section: "library" },
        async () => {
          await turnOff(row, record, row.monitoredBefore.onFailure ?? row.monitoredBefore);
          await patchRow(row, { importSentAt: new Date() });
          sending = true;
          try {
            return await sendImport(
              service,
              found.files.map(({ file, old }) => ({
                file,
                // Only ever by the ids stored here.
                ids: from.kind === "movie" ? { movieId: record.id } : { seriesId: record.id, episodeIds: old.episodeIds },
              })),
              { importMode: "move" },
            );
          } catch (e) {
            // Their words can hold the recycle bin's path, and they would end up in the log.
            const status = e instanceof IntegrationError ? e.status : undefined;
            throw new IntegrationError(service, "the import wasn't accepted", status);
          }
        },
      );
      await patchRow(row, { importCommandId: commandId });
      return { ok: true, message: "The old version is being brought back." };
    } catch (e) {
      console.warn(`[replacements] bring back: ${logText(safeErrorText(e))}`);
      const status = e instanceof IntegrationError ? e.status : undefined;
      if (sending && !(e instanceof FilesChanged) && !(status !== undefined && status >= 400 && status < 500)) {
        return no("No clear answer came back. Aerie keeps watching: it is listed as running until it knows.");
      }
      const reason = sending ? "The old version couldn’t be brought back. The file here is as it was." : "Monitoring couldn’t be turned off, so nothing was brought back.";
      await settleFailed(row, reason);
      return no(reason);
    } finally {
      bustMonitoring(target, record.id);
    }
  }))!;
}

export async function restoreOld(user: AppUser, input: unknown): Promise<ReplacementResult> {
  const id = parseId(input);
  if (!id) return GONE;
  return withStartLock(async () =>
    (await withRow(id, async (): Promise<ReplacementResult> => {
      const row = await getRow(id);
      if (!row || !mayRestore(row, await rowsOfTitle(row.kind, row.externalId))) return GONE;
      const running = await runningRows();
      if (running.some((r) => sameTitle(r, row))) return no("This is already being replaced.");
      if (running.length >= MAX_RUNNING) return no(`${MAX_RUNNING} replacements are running. Wait until one has finished.`);
      try {
        return await start(user, row);
      } catch (e) {
        return failure(user, e, "The old version couldn’t be brought back.");
      }
    })) ?? BUSY,
  );
}
