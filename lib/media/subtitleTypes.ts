// The subtitles of a movie or of one season, as the browser gets them (client-safe).
import type { TitleKind } from "@/lib/media/titleTypes";

export interface MissingSubtitle {
  /** Names the language and variant: "de", "de:hi" or "de:forced". */
  key: string;
  /** e.g. "German (hearing impaired)" */
  name: string;
}

export interface SubtitleItem {
  /** Series only. */
  episode?: number;
  /** Language names. */
  has: string[];
  missing: MissingSubtitle[];
}

/** "unsaved": the file couldn't be written. "still": no answer in time, nothing is claimed. */
export type SearchState = "searching" | "found" | "none" | "unsaved" | "still" | "failed";

export interface SubtitleSearch {
  episode?: number;
  key: string;
  name: string;
  state: SearchState;
  /** The technical reason of a failure, for admins only. */
  reason?: string;
}

export interface SubtitleData {
  /** false: Bazarr (or Radarr/Sonarr) isn't set up, so there is no section at all. */
  configured: boolean;
  /** false: something didn't answer. */
  ok: boolean;
  /** Who didn't answer, when the person may know. */
  down?: string;
  items: SubtitleItem[];
  /** Only for people who may get subtitles. */
  searches: SubtitleSearch[];
}

export interface SubtitleRequest {
  kind: TitleKind;
  /** TMDB id of a movie, TVDB id of a series. */
  id: number;
  season?: number;
  episode?: number;
  /** A key from `MissingSubtitle`. */
  language: string;
}

export function searchText(s: Pick<SubtitleSearch, "state" | "name">): string {
  switch (s.state) {
    case "searching":
      return `Looking for ${s.name} subtitles…`;
    case "found":
      return `${s.name} subtitles are here`;
    case "none":
      return "Nothing found right now";
    case "unsaved":
      return "The subtitle file couldn’t be saved";
    case "still":
      return "Still looking. It’s taking a while, check back later";
    case "failed":
      return "The search didn’t work. Please try again";
  }
}
