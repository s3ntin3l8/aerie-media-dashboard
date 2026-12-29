// One season's episodes as the browser gets them (client-safe). Record ids stay on the server.
export interface TitleEpisode {
  season: number;
  episode: number;
  title?: string;
  /** ISO date and time. */
  airDate?: string;
  hasFile: boolean;
  /** Only with `library` write. */
  monitored?: boolean;
}

export interface SeasonEpisodes {
  episodes: TitleEpisode[];
  /** false when Sonarr didn't answer or isn't set up. */
  ok: boolean;
}
