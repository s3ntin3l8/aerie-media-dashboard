// ============================================================
// AERIE — a title's files and monitoring, read now (server-only)
// Never cached: every decision about a replacement rests on this.
// ============================================================
import "server-only";
import { arrGet } from "@/lib/integrations/clients/arr";
import type { MediaFile } from "@/lib/media/fileFacts";
import type { MonitorTarget } from "@/lib/media/monitorTypes";

const TIMEOUT_MS = 10_000;

export interface FileNow {
  fileId: number;
  /** Empty for a movie. */
  episodeIds: number[];
  /** Without its folder. */
  name: string;
  sizeBytes: number;
  score?: number;
  media: MediaFile;
}

export interface EpisodeNow {
  id: number;
  number: number;
  monitored: boolean;
  fileId?: number;
}

export interface TitleNow {
  /** The movie's file, or the files of the season. */
  files: FileNow[];
  /** The season's episodes; empty for a movie. */
  episodes: EpisodeNow[];
  /** Whether the movie, or the season, is monitored. */
  monitored: boolean;
}

interface ArrFile extends MediaFile {
  id?: number;
  customFormatScore?: number;
  relativePath?: string;
}

const fileNow = (f: ArrFile & { id: number }, episodeIds: number[]): FileNow => ({
  fileId: f.id,
  episodeIds,
  name: f.relativePath?.split(/[\\/]/).filter(Boolean).pop() ?? "file",
  sizeBytes: f.size ?? 0,
  ...(typeof f.customFormatScore === "number" ? { score: f.customFormatScore } : {}),
  media: { size: f.size, mediaInfo: f.mediaInfo },
});

type MovieRecord = { id?: number; monitored?: boolean; movieFile?: ArrFile };
type SeriesRecord = { id?: number; seasons?: { seasonNumber: number; monitored?: boolean }[] };

/**
 * The `known` record for a look that follows one at the history. A movie's file is part of its record,
 * which therefore has to be read after the history; a series' files are asked for in any case.
 */
export const seriesSource = (target: MonitorTarget, record: { source?: unknown }): unknown => (target.kind === "series" ? record.source : undefined);

/** `known`: the record of this title (`findRecord().source`), when it was read just now. */
export async function readNow(target: MonitorTarget, recordId: number, known?: unknown): Promise<TitleNow> {
  if (target.kind === "movie") {
    const movies = known ? [known as MovieRecord] : await arrGet<MovieRecord[]>("radarr", `/api/v3/movie?tmdbId=${target.tmdbId}`, TIMEOUT_MS);
    const movie = movies.find((m) => m.id === recordId);
    if (!movie) throw new Error("radarr didn't list the movie");
    const file = movie.movieFile;
    return { files: file?.id ? [fileNow({ ...file, id: file.id }, [])] : [], episodes: [], monitored: Boolean(movie.monitored) };
  }
  const season = target.season!;
  const [series, list, files] = await Promise.all([
    known ? [known as SeriesRecord] : arrGet<SeriesRecord[]>("sonarr", `/api/v3/series?tvdbId=${target.tvdbId}`, TIMEOUT_MS),
    arrGet<{ id: number; seasonNumber: number; episodeNumber: number; episodeFileId?: number; monitored?: boolean }[]>(
      "sonarr",
      `/api/v3/episode?seriesId=${recordId}&seasonNumber=${season}`,
      TIMEOUT_MS,
    ),
    arrGet<ArrFile[]>("sonarr", `/api/v3/episodefile?seriesId=${recordId}`, TIMEOUT_MS),
  ]);
  const episodes = list
    .filter((e) => e.seasonNumber === season)
    .map((e) => ({ id: e.id, number: e.episodeNumber, monitored: Boolean(e.monitored), ...(e.episodeFileId ? { fileId: e.episodeFileId } : {}) }));
  const ids = [...new Set(episodes.flatMap((e) => (e.fileId ? [e.fileId] : [])))];
  const byId = new Map(files.map((f) => [f.id, f]));
  return {
    // A file the episodes name but the file list doesn't has no details, so nothing is allowed for it.
    files: ids.map((id) => fileNow({ ...(byId.get(id) ?? {}), id }, episodes.filter((e) => e.fileId === id).map((e) => e.id))),
    episodes,
    monitored: Boolean(series.find((s) => s.id === recordId)?.seasons?.find((s) => s.seasonNumber === season)?.monitored),
  };
}

/** The files a replacement of this target is about: all of them, or those holding the named episodes. */
export function filesFor(now: TitleNow, target: MonitorTarget): FileNow[] {
  if (target.kind === "movie" || !target.episodes) return now.files;
  const named = new Set(now.episodes.filter((e) => target.episodes!.includes(e.number)).map((e) => e.id));
  return now.files.filter((f) => f.episodeIds.some((id) => named.has(id)));
}
