// ============================================================
// AERIE — Radarr's and Sonarr's history of one title (server-only)
// Its import events carry the download id: what was really
// imported, whatever the queue still says.
// ============================================================
import "server-only";
import { arrGet } from "@/lib/integrations/clients/arr";
import type { ArrId } from "@/lib/media/monitoring";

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

export const readHistory = (service: ArrId, recordId: number) =>
  arrGet<HistoryRecord[]>(
    service,
    service === "radarr" ? `/api/v3/history/movie?movieId=${recordId}` : `/api/v3/history/series?seriesId=${recordId}`,
    HISTORY_TIMEOUT_MS,
  );
