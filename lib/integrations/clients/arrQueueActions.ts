// ============================================================
// AERIE — changes to the Sonarr/Radarr download queue (server-only)
// Call these inside runOperation(), and only with records the
// server has just read (lib/media/downloadControl.ts).
// ============================================================
import "server-only";
import { arrSend } from "./arr";
import type { ArrQueueEntry } from "./arrQueueFull";

type ArrId = "sonarr" | "radarr";

/** `skipRedownload` is always on: whether to search again is Aerie's button, not their setting. */
export async function arrQueueRemove(
  serviceId: ArrId,
  ids: number[],
  { removeFromClient, blocklist }: { removeFromClient: boolean; blocklist: boolean },
): Promise<void> {
  const query = `removeFromClient=${removeFromClient}&blocklist=${blocklist}&skipRedownload=true`;
  await arrSend(serviceId, "DELETE", `/api/v3/queue/bulk?${query}`, { ids });
}

/** Start an item that waits because of a delay profile. */
export async function arrQueueGrab(serviceId: ArrId, id: number): Promise<void> {
  await arrSend(serviceId, "POST", `/api/v3/queue/grab/${id}`);
}

const unique = (values: (number | undefined)[]): number[] => [...new Set(values.filter((v): v is number => Boolean(v)))];

/** The search command for what these records were downloading, or null when they name nothing. */
export function searchCommand(serviceId: ArrId, records: ArrQueueEntry[]): Record<string, unknown> | null {
  if (serviceId === "radarr") {
    const movieIds = unique(records.map((r) => r.movieId));
    return movieIds.length ? { name: "MoviesSearch", movieIds } : null;
  }
  const episodeIds = unique(records.map((r) => r.episodeId ?? r.episode?.id));
  if (episodeIds.length === 0) return null;
  if (episodeIds.length > 1) {
    const series = unique(records.map((r) => r.seriesId));
    const seasons = [...new Set(records.map((r) => r.episode?.seasonNumber ?? r.seasonNumber))];
    if (series.length === 1 && seasons.length === 1 && seasons[0] !== undefined) {
      return { name: "SeasonSearch", seriesId: series[0], seasonNumber: seasons[0] };
    }
  }
  return { name: "EpisodeSearch", episodeIds };
}

export async function arrSearch(serviceId: ArrId, command: Record<string, unknown>): Promise<void> {
  await arrSend(serviceId, "POST", "/api/v3/command", command);
}
