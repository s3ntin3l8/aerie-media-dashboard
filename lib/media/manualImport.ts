// ============================================================
// AERIE — import a download's files by hand (server-only)
// Radarr and Sonarr list the files (with full paths) and take back
// a command naming them. The browser only ever sees relative paths;
// the command is built here from a fresh read. Callers check
// `downloads` write and that the download is in the queue.
// ============================================================
import "server-only";
import { arrGet, arrSend } from "@/lib/integrations/clients/arr";
import { arrQueueAll, type ArrQueueEntry } from "@/lib/integrations/clients/arrQueueFull";
import { logText } from "@/lib/logText";
import { toItems } from "@/lib/media/downloads";
import { readHistory } from "@/lib/media/importHistory";
import { findEpisodes, findRecord, NotThere, parseTarget } from "@/lib/media/monitoring";
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import type { ImportCandidate, ImportChoice, ImportMatch, ImportTitle } from "@/lib/media/importTypes";

type ArrId = "radarr" | "sonarr";

/** Listing reads every file of the download, which takes a while for a season pack. */
const LIST_TIMEOUT_MS = 45_000;
/** How many files one import can name. */
const MAX_CHOICES = 1000;

/** The files are not the ones the browser was shown. */
export class FilesChanged extends NotThere {}

interface ArrEpisode {
  id: number;
  seasonNumber: number;
  episodeNumber: number;
}

export interface ArrImportItem {
  path: string;
  relativePath?: string;
  name?: string;
  folderName?: string;
  size?: number;
  movie?: { id?: number; tmdbId?: number; title?: string; year?: number };
  series?: { id?: number; tvdbId?: number; title?: string; year?: number; seasons?: { seasonNumber: number }[] };
  episodes?: ArrEpisode[];
  releaseType?: string;
  quality?: { quality?: { name?: string } };
  languages?: { name?: string }[];
  releaseGroup?: string;
  indexerFlags?: number;
  rejections?: { reason?: string }[];
}

/** The records of a download that waits to be imported by hand, or null. */
export async function importableDownload(
  serviceId: ArrId,
  by: { downloadId?: string; queueId?: number },
): Promise<{ downloadId: string; records: ArrQueueEntry[] } | null> {
  const queue = await arrQueueAll(serviceId);
  const downloadId = by.downloadId || queue.find((r) => r.id === by.queueId)?.downloadId;
  if (!downloadId) return null;
  const records = queue.filter((r) => r.downloadId === downloadId);
  return toItems(serviceId, records)[0]?.importable ? { downloadId, records } : null;
}

/** What to list: a download's files, or those of a folder on their server. */
export type ImportFrom = { downloadId: string } | { folder: string };

/**
 * Radarr's and Sonarr's list, in a fixed order so an index means the same twice. A folder's path
 * is in the request and may be in an error: don't log or show those.
 */
export async function readFiles(serviceId: ArrId, from: ImportFrom, timeoutMs = LIST_TIMEOUT_MS): Promise<ArrImportItem[]> {
  const query = "downloadId" in from ? `downloadId=${encodeURIComponent(from.downloadId)}` : `folder=${encodeURIComponent(from.folder)}`;
  const list = await arrGet<ArrImportItem[]>(serviceId, `/api/v3/manualimport?${query}&filterExistingFiles=false`, timeoutMs);
  return (list ?? [])
    .filter((f) => typeof f.path === "string" && f.path)
    .sort((a, b) => (a.path < b.path ? -1 : 1));
}

const baseName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? "file";

/** Never an absolute path: that would say how the server is laid out. */
function shownPath(f: ArrImportItem): string {
  const path = f.relativePath || f.name || "";
  return !path || /^(\/|\\|[a-z]:)/i.test(path) ? baseName(f.path) : path;
}

function matchOf(serviceId: ArrId, f: ArrImportItem): ImportMatch | null {
  if (serviceId === "radarr") {
    const m = f.movie;
    return m?.tmdbId ? { kind: "movie", tmdbId: m.tmdbId, title: m.title ?? "Movie", year: m.year || undefined } : null;
  }
  const episodes = f.episodes ?? [];
  // Episodes of two seasons in one file can't be said in a choice, so it has to be picked.
  const season = episodes[0]?.seasonNumber;
  if (!f.series?.tvdbId || season === undefined || episodes.some((e) => e.seasonNumber !== season)) return null;
  return { kind: "series", tvdbId: f.series.tvdbId, title: f.series.title ?? "Series", season, episodes: episodes.map((e) => e.episodeNumber) };
}

function seriesOf(f: ArrImportItem): ImportTitle | undefined {
  const s = f.series;
  if (!s?.tvdbId) return undefined;
  const seasons = s.seasons?.map((x) => x.seasonNumber).sort((a, b) => a - b);
  return { tvdbId: s.tvdbId, title: s.title ?? "Series", year: s.year || undefined, seasons };
}

export async function listImportCandidates(serviceId: ArrId, downloadId: string): Promise<ImportCandidate[]> {
  const files = await readFiles(serviceId, { downloadId });
  return files.map((f, index) => ({
    index,
    path: shownPath(f),
    sizeBytes: f.size ?? 0,
    match: matchOf(serviceId, f),
    ...(serviceId === "sonarr" ? { series: seriesOf(f) } : {}),
    quality: f.quality?.quality?.name,
    languages: (f.languages ?? []).map((l) => l.name).filter((n): n is string => Boolean(n)),
    warnings: (f.rejections ?? []).map((r) => r.reason).filter((r): r is string => Boolean(r)),
  }));
}

/** Copies of what the browser sent, or null for anything it shouldn't send. */
export function parseChoices(serviceId: ArrId, value: unknown): ImportChoice[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_CHOICES) return null;
  const choices: ImportChoice[] = [];
  for (const entry of value as Partial<ImportChoice>[]) {
    const match = parseTarget(entry?.match);
    const index = entry?.index;
    if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || typeof entry.path !== "string" || !match) return null;
    if (serviceId === "radarr" ? match.kind !== "movie" : match.kind !== "series" || !match.episodes) return null;
    if (choices.some((c) => c.index === index)) return null;
    choices.push({ index, path: entry.path, match });
  }
  return choices;
}

/** The record ids of a chosen match, looked up now. */
async function idsFor(match: MonitorTarget): Promise<{ movieId: number } | { seriesId: number; episodeIds: number[] }> {
  const record = await findRecord(match);
  if (match.kind === "movie") return { movieId: record.id };
  return { seriesId: record.id, episodeIds: await findEpisodes(record.id, match.season!, match.episodes!) };
}

/** A season pack stays one; otherwise the number of episodes says what it is. */
function releaseTypeOf(f: ArrImportItem, episodeIds: number[]): string {
  if (f.releaseType === "seasonPack") return f.releaseType;
  return episodeIds.length > 1 ? "multiEpisode" : "singleEpisode";
}

type Ids = { movieId: number } | { seriesId: number; episodeIds: number[] };

/** The one ManualImport command, for files already read and checked. Returns the command id. */
export async function sendImport(
  serviceId: ArrId,
  chosen: { file: ArrImportItem; ids: Ids }[],
  from: { downloadId?: string; importMode: "auto" | "move" },
): Promise<number> {
  const files = chosen.map(({ file, ids }) => ({
    path: file.path,
    folderName: file.folderName,
    quality: file.quality,
    languages: file.languages,
    releaseGroup: file.releaseGroup,
    indexerFlags: file.indexerFlags ?? 0,
    ...(from.downloadId ? { downloadId: from.downloadId } : {}),
    ...ids,
    ...("episodeIds" in ids ? { releaseType: releaseTypeOf(file, ids.episodeIds) } : {}),
  }));
  const command = await arrSend<{ id?: number }>(serviceId, "POST", "/api/v3/command", { name: "ManualImport", importMode: from.importMode, files });
  if (!command?.id) throw new Error(`${serviceId} did not start the import`);
  return command.id;
}

/**
 * Send the ManualImport command for the chosen files and remember it, so its progress can be asked
 * about. Returns the command id. Call it inside runOperation().
 */
export async function runManualImport(serviceId: ArrId, downloadId: string, choices: ImportChoice[]): Promise<number> {
  const found = await readFiles(serviceId, { downloadId });
  const chosen = choices.map((c) => {
    const file = found[c.index];
    if (!file || shownPath(file) !== c.path) throw new FilesChanged("The files have changed since you looked. Please check them again.");
    return { file, match: c.match };
  });
  const files = [];
  const wanted: Omit<ChosenIds, "after">[] = [];
  for (const { file, match } of chosen) {
    const ids = await idsFor(match);
    wanted.push("movieId" in ids ? { recordId: ids.movieId } : { recordId: ids.seriesId, episodeIds: ids.episodeIds });
    files.push({ file, ids });
  }
  const after = await historyEnds(serviceId, wanted.map((w) => w.recordId));
  const commandId = await sendImport(serviceId, files, { downloadId, importMode: "auto" });
  rememberImport(serviceId, commandId, {
    downloadId,
    targets: chosen.map((c) => c.match),
    chosen: wanted.map((w) => ({ ...w, after: after.get(w.recordId) })),
    allFiles: chosen.length === found.length,
  });
  return commandId;
}

/**
 * The newest history id of each title before the command, so an earlier import of the same download
 * doesn't pass for this one. A history that can't be read is left out and doesn't stop the import.
 */
async function historyEnds(serviceId: ArrId, recordIds: number[]): Promise<Map<number, number>> {
  const ends = new Map<number, number>();
  await Promise.all(
    [...new Set(recordIds)].map(async (id) => {
      try {
        ends.set(id, (await readHistory(serviceId, id)).reduce((max, h) => Math.max(max, h.id), 0));
      } catch (e) {
        console.warn(`[downloads] history not read: ${logText(e)}`);
      }
    }),
  );
  return ends;
}

// ── Imports Aerie started ───────────────────────────────────
interface ChosenIds {
  /** The movie or series. */
  recordId: number;
  /** series only */
  episodeIds?: number[];
  after?: number;
}
export interface StartedImport {
  at: number;
  downloadId: string;
  targets: MonitorTarget[];
  chosen: ChosenIds[];
  /** Every file that was listed. */
  allFiles: boolean;
}
const KEEP_MS = 30 * 60_000;
const MAX_KEPT = 200;
// One store per process: Next loads server actions and route handlers as separate modules.
const shared = globalThis as typeof globalThis & { __aerieImports?: Map<string, StartedImport> };
const imports = (shared.__aerieImports ??= new Map());

function rememberImport(serviceId: ArrId, commandId: number, entry: Omit<StartedImport, "at">): void {
  const now = Date.now();
  for (const [key, i] of imports) if (now - i.at > KEEP_MS || imports.size >= MAX_KEPT) imports.delete(key);
  imports.set(`${serviceId}:${commandId}`, { at: now, ...entry });
}

/** An import Aerie started, or undefined: other commands are not read. */
export function knownImport(serviceId: ArrId, commandId: number): StartedImport | undefined {
  const found = imports.get(`${serviceId}:${commandId}`);
  return found && Date.now() - found.at <= KEEP_MS ? found : undefined;
}
