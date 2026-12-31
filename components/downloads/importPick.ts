// What the import dialog holds for each file (client-safe): the match as picked so far.
import type { ImportCandidate, ImportChoice, ImportTitle } from "@/lib/media/importTypes";

export interface Pick {
  title?: ImportTitle;
  season?: number;
  episodes: number[];
}

export const complete = (pick: Pick, movie: boolean): boolean =>
  Boolean(pick.title) && (movie || (pick.season !== undefined && pick.episodes.length > 0));

/** The guess Radarr or Sonarr made; `season` is what the queue says the download is. */
export function firstPick(file: ImportCandidate, season: number | undefined): Pick {
  const m = file.match;
  if (m?.kind === "movie") return { title: { tmdbId: m.tmdbId, title: m.title, year: m.year }, episodes: [] };
  if (m?.kind === "series") {
    return { title: file.series ?? { tvdbId: m.tvdbId, title: m.title }, season: m.season, episodes: m.episodes };
  }
  return { title: file.series, season: file.series ? season : undefined, episodes: [] };
}

const pad = (n: number) => String(n).padStart(2, "0");

export function pickText(pick: Pick, movie: boolean): string {
  const { title, season, episodes } = pick;
  if (!title) return movie ? "No movie chosen yet" : "No series chosen yet";
  if (movie) return title.year ? `${title.title} (${title.year})` : title.title;
  if (season === undefined || episodes.length === 0) return `${title.title}, no episode chosen yet`;
  return `${title.title} ${[...episodes].sort((a, b) => a - b).map((e) => `S${pad(season)}E${pad(e)}`).join(", ")}`;
}

/** Only for a complete pick. */
export function choiceOf(file: ImportCandidate, pick: Pick, movie: boolean): ImportChoice {
  return {
    index: file.index,
    path: file.path,
    match: movie
      ? { kind: "movie", tmdbId: pick.title!.tmdbId! }
      : { kind: "series", tvdbId: pick.title!.tvdbId!, season: pick.season!, episodes: pick.episodes },
  };
}

/** Ticked at first: the files that are recognised, or else the biggest one. */
export function firstSelected(files: ImportCandidate[]): number[] {
  const known = files.filter((f) => f.match).map((f) => f.index);
  if (known.length > 0 || files.length === 0) return known;
  return [files.reduce((a, b) => (b.sizeBytes > a.sizeBytes ? b : a)).index];
}

/** The episodes a complete series pick names, to find two files for one. */
export const episodeKeys = (pick: Pick): string[] =>
  complete(pick, false) ? pick.episodes.map((e) => `${pick.title!.tvdbId}:${pick.season}:${e}`) : [];

/** Those that more than one of the picks names. */
export function sharedKeys(picks: Pick[]): Set<string> {
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const key of picks.flatMap(episodeKeys)) (seen.has(key) ? shared : seen).add(key);
  return shared;
}
