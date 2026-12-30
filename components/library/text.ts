// The one state under a poster, in words (client-safe).
import { isMovie } from "@/components/downloads/text";
import type { DownloadItem } from "@/lib/media/downloadTypes";
import type { LibraryEntry } from "@/lib/media/libraryTypes";
import { sharpness } from "@/lib/media/titleText";

export type TileTone = "ready" | "way" | "waiting" | "warn" | "off";

export interface TileState {
  text: string;
  tone: TileTone;
  icon?: string;
}

/** What the queue says about one title: a season has several downloads. */
export function downloadState(items: DownloadItem[], phone: boolean): TileState | undefined {
  if (items.length === 0) return undefined;
  if (items.some((i) => i.state === "attention")) return { text: phone ? "Stuck" : "Download stuck", tone: "warn", icon: "warning" };
  const moving = items.filter((i) => i.state === "downloading" || i.state === "importing");
  if (moving.length === 0) {
    const paused = items.every((i) => i.state === "paused");
    return { text: paused ? "Paused" : "Queued", tone: "waiting", icon: "schedule" };
  }
  const size = moving.reduce((n, i) => n + i.sizeBytes, 0);
  const pct = size > 0 ? moving.reduce((n, i) => n + i.pct * i.sizeBytes, 0) / size : moving[0].pct;
  const rounded = `${Math.round(pct)}%`;
  return { text: phone ? rounded : `Downloading, ${rounded}`, tone: "way", icon: "download" };
}

export function libraryState(entry: LibraryEntry, phone: boolean): TileState {
  switch (entry.state) {
    case "complete":
      return { text: sharpness(entry.resolution) ?? "Complete", tone: "ready", icon: "check" };
    case "partial": {
      const have = entry.episodes ? `${entry.episodes.have} of ${entry.episodes.wanted}` : "Partly here";
      return { text: phone || !entry.episodes ? have : `${have} episodes`, tone: "warn", icon: "warning" };
    }
    case "unreleased":
      return { text: entry.kind === "series" ? "Not aired" : "Not out yet", tone: "waiting", icon: "schedule" };
    case "unmonitored":
      return { text: "Not monitored", tone: "off" };
    default:
      return { text: "Missing", tone: "off" };
  }
}

/** The queue's downloads of each title, by TMDB or TVDB id, never by name. */
export function downloadsByTitle(items: DownloadItem[]): Map<string, DownloadItem[]> {
  const found = new Map<string, DownloadItem[]>();
  for (const item of items) {
    const movie = isMovie(item.serviceId);
    const id = movie ? item.tmdbId : item.tvdbId;
    if (!id) continue;
    const key = `${movie ? "movie" : "series"}:${id}`;
    found.set(key, [...(found.get(key) ?? []), item]);
  }
  return found;
}
