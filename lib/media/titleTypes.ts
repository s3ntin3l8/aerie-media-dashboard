// ============================================================
// AERIE — one title, as the browser gets it (client-safe)
// Filled by lib/media/title.ts and shortened for the person by
// lib/media/titleViewer.ts. Served by /api/media/[kind]/[id].
// Whoever may read the library gets the file and the details;
// what is marked "Only with `library` write" is left out for others.
// ============================================================
import type { DownloadState } from "@/lib/media/downloadTypes";
import type { RequestStatus } from "@/lib/types";

/** Movies are addressed by their TMDB id, series by their TVDB id. */
export type TitleKind = "movie" | "series";

export type LibraryState = "available" | "partial" | "downloading" | "missing" | "unmonitored";

export interface TitleFile {
  /** Radarr/Sonarr quality name, e.g. "WEBDL-2160p". For a series, the most common one. */
  quality?: string;
  /** e.g. "2160p" */
  resolution?: string;
  /** "SDR", "HDR10", "HDR10+", "Dolby Vision", "HLG" or "HDR" */
  dynamicRange?: string;
  /** e.g. "TrueHD Atmos 7.1" */
  sound?: string;
  /** Language names, e.g. "English". For a series, those of any episode. */
  audioLanguages: string[];
  subtitles: string[];
  /** Release or file name (movies only). Only with `library` write. */
  release?: string;
  /** The file's size (movies and episodes). Only with `library` write. */
  sizeBytes?: number;
  /** Its custom-format score (movies and episodes). Only with `library` write. */
  score?: number;
}

export interface TitleSeason {
  /** 0 holds the specials. */
  number: number;
  monitored: boolean;
  /** Episodes that are here. */
  episodeFileCount: number;
  /** Episodes that are here or wanted and already aired. */
  episodeCount: number;
  /** All episodes of the season, aired or not. */
  totalEpisodeCount: number;
  /** On disk. */
  sizeBytes: number;
}

export interface TitleDownload {
  /** The item's key on /api/downloads. Only with `downloads` read. */
  key?: string;
  state: DownloadState;
  /** 0 to 100 */
  pct: number;
  etaSec?: number;
  quality?: string;
  sizeBytes: number;
}

export interface TitleLibrary {
  /** The Radarr/Sonarr record id. Only with `library` write. */
  id?: number;
  monitored: boolean;
  /** Only with `library` write. */
  qualityProfile?: string;
  /** Only with `library` write. */
  path?: string;
  /** On disk, for everyone who may read the library. */
  sizeBytes: number;
  state: LibraryState;
  file: TitleFile | null;
  /** With state "downloading": the first matching download. */
  download?: TitleDownload;
  /** Series only, in season order. */
  seasons?: TitleSeason[];
}

export interface TitleRequest {
  status: RequestStatus;
  requestedBy?: string;
  /** ISO date and time. */
  requestedAt?: string;
  /** Is this the viewer's own request? */
  own: boolean;
}

export type TitleEventType = "grabbed" | "imported" | "failed" | "deleted";

export interface TitleEvent {
  id: number;
  event: TitleEventType;
  /** ISO date and time. */
  when: string;
  release?: string;
  quality?: string;
  indexer?: string;
  /** Series: "S02E04". */
  episode?: string;
}

export interface TitleReleaseDates {
  inCinemas?: string;
  digital?: string;
  physical?: string;
  /** Series: the first episode. */
  firstAired?: string;
  /** Series: the next episode. */
  nextAiring?: string;
}

/** What lib/media/links.ts (`mediaLinks`) needs. Each only if the person may use it. */
export interface TitleLinks {
  plexUrl?: string;
  jellyfinItemId?: string;
  /** "/movie/{slug}" or "/series/{slug}". Only with `library` write. */
  arrDeepPath?: string;
}

export interface TitleCastMember {
  name: string;
  /** Who they play. */
  role?: string;
  /** A small picture, through /api/artwork. */
  art?: string;
}

export interface TitleDetail {
  kind: TitleKind;
  tmdbId?: number;
  /** Series only. */
  tvdbId?: number;
  /** Missing only when no service could say (then `incomplete` is true). */
  title?: string;
  year?: number;
  /** Minutes; of one episode for a series. */
  runtime?: number;
  overview?: string;
  genres: string[];
  /** Movies only. */
  studio?: string;
  /** Series only. */
  network?: string;
  /** Movies only: the film series, when it has a page (/library/collection/{tmdbId}). */
  collection?: { tmdbId: number; name: string };
  poster?: string;
  background?: string;
  releaseDates: TitleReleaseDates;
  /** A YouTube address, built by the server. */
  trailer?: string;
  /** At most 8, the leading parts first. */
  cast?: TitleCastMember[];
  /** At most 3: a movie's directors, a series' creators. */
  by?: string[];
  /** "s6" (Radarr) and "s5" (Sonarr) for someone who may not see that service. */
  serviceId: "radarr" | "sonarr" | "s6" | "s5";
  library: TitleLibrary | null;
  /** false when Radarr/Sonarr didn't answer or isn't set up: a null `library` then says nothing. */
  libraryKnown: boolean;
  request: TitleRequest | null;
  /** Newest first, at most 25. Empty without `library` write. */
  history: TitleEvent[];
  /** Names of the services that didn't answer, as far as the person may be told. */
  unavailable: string[];
  /** Something didn't answer, whether or not `unavailable` may name it. */
  incomplete: boolean;
  links: TitleLinks;
}
