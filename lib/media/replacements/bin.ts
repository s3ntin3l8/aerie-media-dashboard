// ============================================================
// AERIE — a replaced file in the recycle bin (server-only)
// Found by name and exact size, for this title, and only when
// exactly one file fits. Paths stay on the server: an error from
// these requests is never logged or shown, as it may hold one.
// ============================================================
import "server-only";
import { arrGet } from "@/lib/integrations/clients/arr";
import { IntegrationError } from "@/lib/integrations/http";
import { readFiles, type ArrImportItem } from "@/lib/media/manualImport";
import { recycleBinPath } from "@/lib/media/recycleBin";
import type { ReplacedFile } from "@/lib/media/replacementTypes";
import { patchRow, type Row } from "@/lib/media/replacements/store";

/** Two lists and the two reads before them stay within the job's 45 seconds. */
const LIST_TIMEOUT_MS = 12_000;

const trimmed = (path: string) => path.replace(/[\\/]+$/, "");
const separator = (path: string) => (path.includes("\\") && !path.includes("/") ? "\\" : "/");
const baseName = (path: string) => trimmed(path).split(/[\\/]/).pop() ?? "";
export const parentOf = (path: string) => path.replace(/[\\/][^\\/]*$/, "");
const childOf = (folder: string, name: string) => `${trimmed(folder)}${separator(folder)}${name}`;
export const isInside = (path: string, folder: string) =>
  path.startsWith(`${trimmed(folder)}${separator(folder)}`) && !path.split(/[\\/]/).includes("..");

/** The same name, or with the number the recycle bin adds when it is taken: `Film_2.mkv`. */
export function isOldName(found: string, old: string): boolean {
  if (found === old) return true;
  const dot = old.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [old.slice(0, dot), old.slice(dot)] : [old, ""];
  return found.startsWith(`${stem}_`) && found.endsWith(ext) && /^\d+$/.test(found.slice(stem.length + 1, found.length - ext.length));
}

/** The title's own folder in Radarr or Sonarr. */
export async function titleFolder(row: Pick<Row, "serviceId" | "recordId">): Promise<string> {
  const path = row.serviceId === "radarr" ? "movie" : "series";
  const record = await arrGet<{ path?: string }>(row.serviceId, `/api/v3/${path}/${row.recordId}`, 8_000);
  if (!record?.path) throw new Error(`${row.serviceId} didn't say where the title is`);
  return record.path;
}

/**
 * A recycle bin that is the title's folder, inside it or around it can't be used: an import from
 * there could leave the file where the bin is emptied.
 */
export const binInTitle = (bin: string, folder: string) => trimmed(bin) === trimmed(folder) || isInside(bin, folder) || isInside(folder, bin);

/** Whether Radarr or Sonarr takes the listed file for something else than `old` of this title. */
export function otherTitle(row: Pick<Row, "kind" | "externalId" | "recordId">, old: ReplacedFile, item: ArrImportItem): boolean {
  if (row.kind === "movie") return Boolean(item.movie) && (item.movie!.tmdbId !== row.externalId || item.movie!.id !== row.recordId);
  if (item.series && (item.series.tvdbId !== row.externalId || item.series.id !== row.recordId)) return true;
  return (item.episodes ?? []).some((e) => !old.episodeIds.includes(e.id));
}

const assigned = (row: Pick<Row, "kind">, item: ArrImportItem) => Boolean(row.kind === "movie" ? item.movie : item.series);

/** A folder's files; none when it can't be listed, which a big recycle bin may not be able to. */
async function listed(row: Row, folder: string): Promise<ArrImportItem[]> {
  try {
    return await readFiles(row.serviceId, { folder }, LIST_TIMEOUT_MS);
  } catch (e) {
    const status = e instanceof IntegrationError && e.status ? ` (HTTP ${e.status})` : "";
    console.warn(`[replacements] #${row.id}: the recycle bin wasn't listed${status}`);
    return [];
  }
}

/** Store where the old files are, for those where exactly one file fits. */
export async function findOldFiles(row: Row, signal: AbortSignal): Promise<void> {
  const bin = await recycleBinPath(row.serviceId);
  if (!bin) return;
  const folder = await titleFolder(row);
  if (binInTitle(bin, folder)) return;
  const own = childOf(bin, baseName(folder));

  const fitting = (items: ArrImportItem[], old: ReplacedFile) =>
    items.filter(
      (item) =>
        isInside(item.path, bin) &&
        item.size === old.sizeBytes &&
        isOldName(baseName(item.path), old.name) &&
        // What they can't tell apart has to be in the title's own folder.
        (assigned(row, item) || isInside(item.path, own)) &&
        !otherTitle(row, old, item),
    );
  const missing = () => row.oldFiles.filter((old) => !old.binPath);

  // The title's own folder first: the whole bin may be too much to list.
  let items = await listed(row, own);
  if (missing().some((old) => fitting(items, old).length === 0)) {
    const all = await listed(row, bin);
    items = [...items, ...all.filter((a) => !items.some((i) => i.path === a.path))];
  }
  const oldFiles = row.oldFiles.map((old) => {
    const found = old.binPath || old.binGone ? [] : fitting(items, old);
    return found.length === 1 ? { ...old, binPath: found[0].path, binRoot: bin } : old;
  });
  signal.throwIfAborted();
  if (oldFiles.some((f, i) => f !== row.oldFiles[i])) await patchRow(row, { oldFiles, updatedAt: row.updatedAt });
}
