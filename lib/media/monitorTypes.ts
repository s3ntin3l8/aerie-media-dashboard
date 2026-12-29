// ============================================================
// AERIE — monitoring and searches: what the browser sends and
// gets (client-safe). It names a title by its public id; the
// server finds the records.
// ============================================================

export type MonitorTarget =
  | { kind: "movie"; tmdbId: number }
  /** Without `season` the whole series; `episodes` are episode numbers of that season. */
  | { kind: "series"; tvdbId: number; season?: number; episodes?: number[] };

export type ChangeResult = { ok: true } | { ok: false; message: string };

export type SearchStarted =
  /** `service` is what /api/media/command takes back; a hidden service is named by its alias. */
  { ok: true; service: string; commandId: number } | { ok: false; message: string };

export type CommandStatus = "queued" | "started" | "completed" | "failed" | "aborted" | "cancelled" | "orphaned";

export const FINAL_STATUSES: CommandStatus[] = ["completed", "failed", "aborted", "cancelled", "orphaned"];

export interface SearchStatus {
  status: CommandStatus;
  /** Radarr's or Sonarr's own words, without addresses or keys. Admins only. */
  message?: string;
  /** Once completed: a new download for this title is in the queue. Absent when the queue couldn't be read. */
  started?: boolean;
}
