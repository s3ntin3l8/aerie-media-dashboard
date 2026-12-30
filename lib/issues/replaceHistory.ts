// ============================================================
// AERIE — the history of a reported title (server-only)
// Which grab the file here came from, and which grab is the new
// one. Matched by download id through the import event: a release
// name is never enough to block something.
// ============================================================
import "server-only";
import { safeErrorText } from "@/lib/admin/operations";
import { arrGet } from "@/lib/integrations/clients/arr";
import type { ArrId } from "@/lib/media/monitoring";
import type { MonitorTarget } from "@/lib/media/monitorTypes";

export const HISTORY_TIMEOUT_MS = 15_000;

export interface HistoryRecord {
  id: number;
  eventType?: string;
  date?: string;
  sourceTitle?: string;
  downloadId?: string;
  episodeId?: number;
  data?: { fileId?: string; releaseSource?: string };
}

export const IMPORTED = ["downloadFolderImported", "movieFolderImported", "seriesFolderImported"];

export const sameId = (a: string | undefined, b: string | undefined) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** A release name from the history, as the search results showed it. */
export const releaseName = (title: string | undefined) => safeErrorText((title ?? "").replace(/magnet:[^\s"'<>]+/gi, "[url]"));

export const readHistory = (service: ArrId, recordId: number) =>
  arrGet<HistoryRecord[]>(
    service,
    service === "radarr" ? `/api/v3/history/movie?movieId=${recordId}` : `/api/v3/history/series?seriesId=${recordId}`,
    HISTORY_TIMEOUT_MS,
  );

export interface Reported {
  /** Sonarr's ids of the reported episodes, and of those sharing their files; empty for a movie. */
  episodeIds: number[];
  fileIds: number[];
}

/** The files the report is about, as they are now. */
export async function reportedFiles(target: MonitorTarget, recordId: number): Promise<Reported> {
  if (target.kind === "movie") {
    const movies = await arrGet<{ id?: number; movieFile?: { id?: number } }[]>("radarr", `/api/v3/movie?tmdbId=${target.tmdbId}`, HISTORY_TIMEOUT_MS);
    const file = movies.find((m) => m.id === recordId)?.movieFile?.id;
    return { episodeIds: [], fileIds: file ? [file] : [] };
  }
  const list = await arrGet<{ id: number; seasonNumber: number; episodeNumber: number; episodeFileId?: number }[]>(
    "sonarr",
    `/api/v3/episode?seriesId=${recordId}&seasonNumber=${target.season}`,
    HISTORY_TIMEOUT_MS,
  );
  const season = list.filter((e) => e.seasonNumber === target.season);
  const named = target.episodes ? season.filter((e) => target.episodes!.includes(e.episodeNumber)) : season;
  const fileIds = [...new Set(named.flatMap((e) => (e.episodeFileId ? [e.episodeFileId] : [])))];
  // A double episode is one file: both belong to the report.
  const shared = season.filter((e) => named.includes(e) || (e.episodeFileId && fileIds.includes(e.episodeFileId)));
  return { episodeIds: shared.map((e) => e.id), fileIds };
}

export type OldGrab =
  | { kind: "found"; id: number; downloadId: string; title: string; releaseSource?: string }
  | { kind: "not-found" | "pack" | "several" | "no-file" | "already" };

const newest = (records: HistoryRecord[]) => [...records].sort((a, b) => b.id - a.id)[0];

/** The grab the reported file came from. Anything less than certain is not a grab to block. */
export function oldGrab(history: HistoryRecord[], movie: boolean, { episodeIds, fileIds }: Reported): OldGrab {
  if (fileIds.length === 0) return { kind: "no-file" };
  const imports = fileIds.map((file) =>
    newest(history.filter((r) => IMPORTED.includes(r.eventType ?? "") && r.data?.fileId === String(file))),
  );
  if (imports.some((r) => !r?.downloadId)) return { kind: "not-found" };
  const downloadId = imports[0].downloadId!;
  if (imports.some((r) => !sameId(r.downloadId, downloadId))) return { kind: "several" };

  const grabs = history.filter((r) => r.eventType === "grabbed" && sameId(r.downloadId, downloadId));
  if (grabs.length === 0) return { kind: "not-found" };
  // Marking one grab as failed blocks the whole release, and Sonarr then searches for all it held.
  if (!movie && grabs.some((g) => !episodeIds.includes(g.episodeId ?? -1))) return { kind: "pack" };
  if (history.some((r) => r.eventType === "downloadFailed" && sameId(r.downloadId, downloadId))) return { kind: "already" };
  const grab = newest(grabs);
  return { kind: "found", id: grab.id, downloadId, title: releaseName(grab.sourceTitle), releaseSource: grab.data?.releaseSource };
}

/** The download id of the grab just made: a grab of that name, newer than everything seen before it. */
export function newDownload(history: HistoryRecord[], link: { title: string; after?: number; at: number; episodeIds: number[] }): string | undefined {
  const fresh = history.filter(
    (r) =>
      r.eventType === "grabbed" &&
      r.downloadId &&
      (link.after === undefined ? Date.parse(r.date ?? "") >= link.at - 60_000 : r.id > link.after) &&
      (link.episodeIds.length === 0 || link.episodeIds.includes(r.episodeId ?? -1)) &&
      releaseName(r.sourceTitle) === link.title,
  );
  // The first one is ours; a later one of the same name is a search Radarr or Sonarr made itself.
  return fresh.sort((a, b) => a.id - b.id)[0]?.downloadId;
}
