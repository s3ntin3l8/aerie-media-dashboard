// ============================================================
// AERIE — the complete Sonarr/Radarr download queue (server-only)
// Every page, with the movie or series of each record. arrQueue() in
// ./arr.ts is the short list behind the dashboard panel.
// ============================================================
import "server-only";
import { arrGet } from "./arr";

export const QUEUE_PAGE_SIZE = 200;
export const QUEUE_MAX_PAGES = 10;

export type ArrImage = { coverType: string; remoteUrl?: string; url?: string };

export interface ArrQueueEntry {
  id: number;
  downloadId?: string;
  /** the release name */
  title?: string;
  status?: string;
  trackedDownloadStatus?: string;
  trackedDownloadState?: string;
  statusMessages?: { title?: string; messages?: string[] }[];
  errorMessage?: string;
  size?: number;
  sizeleft?: number;
  estimatedCompletionTime?: string;
  protocol?: string;
  downloadClient?: string;
  indexer?: string;
  quality?: { quality?: { name?: string } };
  seasonNumber?: number;
  movieId?: number;
  seriesId?: number;
  episodeId?: number;
  movie?: { title?: string; year?: number; tmdbId?: number; images?: ArrImage[] };
  series?: { title?: string; tmdbId?: number; tvdbId?: number; images?: ArrImage[] };
  episode?: { id?: number; seasonNumber?: number; episodeNumber?: number };
}

const INCLUDE = {
  radarr: "includeMovie=true&includeUnknownMovieItems=true",
  sonarr: "includeSeries=true&includeEpisode=true&includeUnknownSeriesItems=true",
} as const;

/** All records, up to QUEUE_MAX_PAGES pages. Throws when any page fails: a cut-off queue would look complete. */
export async function arrQueueAll(serviceId: "sonarr" | "radarr"): Promise<ArrQueueEntry[]> {
  // By id: the queue can move between two page reads and repeat a record.
  const byId = new Map<number, ArrQueueEntry>();
  let read = 0;
  for (let page = 1; page <= QUEUE_MAX_PAGES; page++) {
    const data = await arrGet<{ totalRecords?: number; records?: ArrQueueEntry[] }>(
      serviceId,
      `/api/v3/queue?page=${page}&pageSize=${QUEUE_PAGE_SIZE}&${INCLUDE[serviceId]}`,
      10_000,
    );
    const records = data?.records ?? [];
    for (const record of records) byId.set(record.id, record);
    read += records.length;
    if (records.length === 0 || read >= (data?.totalRecords ?? 0)) break;
  }
  return [...byId.values()];
}
