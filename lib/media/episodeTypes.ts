import type { TitleFile } from "@/lib/media/titleTypes";

// One season's episodes as the browser gets them (client-safe). Record ids stay on the server.
export interface TitleEpisode {
  season: number;
  episode: number;
  title?: string;
  overview?: string;
  /** Minutes. */
  runtimeMin?: number;
  /** ISO date and time. */
  airDate?: string;
  hasFile: boolean;
  /** Only with `library` write. */
  monitored?: boolean;
  /** The file that is here. Its size and score only with `library` write. */
  file?: TitleFile;
}

export interface SeasonEpisodes {
  episodes: TitleEpisode[];
  /** false when Sonarr didn't answer or isn't set up. */
  ok: boolean;
}
