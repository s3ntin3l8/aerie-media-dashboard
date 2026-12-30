// ============================================================
// AERIE — importing a stuck download by hand: types (client-safe)
// The browser names a file by its index and relative path, and a
// match by TMDB or TVDB id. The server has the real paths.
// ============================================================
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import type { CommandStatus } from "@/lib/media/monitorTypes";
import type { DownloadResult } from "@/lib/media/downloadTypes";

export type ImportMatch =
  | { kind: "movie"; tmdbId: number; title: string; year?: number }
  | { kind: "series"; tvdbId: number; title: string; season: number; episodes: number[] };

/** A movie or series already in Radarr or Sonarr, to match a file to. */
export interface ImportTitle {
  tmdbId?: number;
  tvdbId?: number;
  title: string;
  year?: number;
  /** series only */
  seasons?: number[];
}

export interface ImportEpisode {
  number: number;
  title?: string;
  hasFile: boolean;
}

export interface ImportCandidate {
  index: number;
  /** Relative to the download's folder. */
  path: string;
  sizeBytes: number;
  /** null: Radarr or Sonarr couldn't tell what it is. */
  match: ImportMatch | null;
  /** The series Sonarr recognised, also when it couldn't tell the episode. */
  series?: ImportTitle;
  quality?: string;
  languages: string[];
  /** Why it wasn't imported by itself. */
  warnings: string[];
}

export interface ImportCandidates {
  files: ImportCandidate[];
}

export interface ImportChoice {
  index: number;
  path: string;
  /** For a series: with `season` and `episodes`. */
  match: MonitorTarget;
}

export interface ImportResult extends DownloadResult {
  /** `service` and `commandId` are what /api/downloads/command takes. */
  service?: string;
  commandId?: number;
  /** The files are not what the dialog listed: read them again. */
  changed?: boolean;
}

export interface ImportStatus {
  status: CommandStatus;
  /** Radarr's or Sonarr's own words. Admins only. */
  message?: string;
  /** Once completed: the download is still in the queue and stuck. */
  stuck?: boolean;
}

/**
 * A link that opens the import dialog of a stuck download on /downloads, for people with
 * `downloads` write. It names one of the download's queue records.
 */
export const importHref = (serviceId: string, queueId: number): string => `/downloads?import=${serviceId}:${queueId}`;
