// ============================================================
// AERIE — the complete download queue: types (client-safe)
// Filled by lib/media/downloads.ts. The Downloads data and the state
// of a request (lib/media/requestStatus.ts) are read from it.
// ============================================================

/** `attention`: stuck or failed, `problem` says why. */
export type DownloadState = "downloading" | "queued" | "delayed" | "paused" | "importing" | "attention";

/** The download in its download client. The browser of a non-admin gets no `itemId`. */
export interface DownloadClientItem {
  /** "nzbget" or "qbittorrent"; its alias (lib/sourceAlias.ts) for someone who may not see that service. */
  serviceId?: string;
  /** The torrent hash or NZBID. */
  itemId?: string;
  /** bytes per second */
  speedBps?: number;
  paused: boolean;
  /** Pausing or resuming it would do something. */
  pausable: boolean;
}

/** One download, however many queue records Radarr or Sonarr has for it (a season pack has one per episode). */
export interface DownloadItem {
  /** `serviceId:downloadId`, or `serviceId:q<queueId>` when there is no download id and for non-admins. */
  key: string;
  /** "s5" (Sonarr) and "s6" (Radarr) in the browser of someone who may not see that service. */
  serviceId: "sonarr" | "radarr" | "s5" | "s6";
  /** Every queue record behind this item. */
  queueIds: number[];
  /** Admins only. */
  downloadId?: string;
  title: string;
  /** The year, "S02E04", or "Season 1, 8 episodes". */
  subtitle?: string;
  /** The season numbers of a series download, when Sonarr says. */
  seasons?: number[];
  /** The release name. Never for people without `downloads` read. */
  release: string;
  tmdbId?: number;
  tvdbId?: number;
  /** proxied cover-art URL (/api/artwork?…) */
  art?: string;
  quality?: string;
  clientName?: string;
  /** Only when a download client has it. */
  client?: DownloadClientItem;
  indexer?: string;
  protocol?: string;
  /** 0 to 100 */
  pct: number;
  sizeBytes: number;
  leftBytes: number;
  etaSec?: number;
  state: DownloadState;
  /** The first upstream status message, only with `attention`. */
  problem?: string;
  /** Stalled or failed: looking for another release can help. */
  retryable?: boolean;
  /** Finished, and Radarr or Sonarr waits for someone to say what the files are. */
  importable?: boolean;
}

/** Whether a service's queue could be read. `error` is a short reason, never a URL. */
export interface DownloadSource {
  id: string;
  name: string;
  ok: boolean;
  error?: string;
}

export interface Downloads {
  items: DownloadItem[];
  sources: DownloadSource[];
  /** Imports since local midnight. */
  importedToday: number;
  /** Aerie has slowed the downloads down because someone watches from outside. */
  slowed?: boolean;
}

/** How the browser names a download it wants changed. */
export interface DownloadTarget {
  /** As the item carries it, so possibly an alias. */
  serviceId: string;
  /** Admins only; everyone else names a queue record. */
  downloadId?: string;
  queueId?: number;
  /** What the page showed, only compared with what the queue says now. */
  shown: { title: string; release: string };
}

export type RemoveMode = "remove" | "block" | "block-and-search";

export interface DownloadResult {
  ok: boolean;
  message: string;
}
