// ============================================================
// AERIE — adding a title to Radarr or Sonarr (client-safe)
// Served by /api/media/add-options; sent to addTitle().
// ============================================================
import type { TitleKind } from "@/lib/media/titleTypes";

/** What of a series Sonarr should follow; these are Sonarr's own names. */
export const MONITOR_CHOICES = ["all", "future", "missing"] as const;
export type MonitorChoice = (typeof MONITOR_CHOICES)[number];

export interface AddOptions {
  profiles: { id: number; name: string }[];
  /** Root folders. `label` is the path, unless it names a service the person may not see. */
  folders: { id: number; label: string; freeBytes?: number }[];
  /** What most of the service's titles use. */
  profileId?: number;
  folderId?: number;
}

/** Ids and choices only: the server looks up the title and the folder's path itself. */
export interface AddRequest {
  kind: TitleKind;
  /** TMDB id of a movie, TVDB id of a series. */
  id: number;
  profileId: number;
  folderId: number;
  /** Series only. */
  monitor?: MonitorChoice;
  /** Search right away. */
  search: boolean;
}
