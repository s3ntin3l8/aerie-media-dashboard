// Whether a release holds the episodes it would have to. The start and the list of releases
// ask this same function, so that nothing is offered that the start would refuse.
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import type { Covers } from "@/lib/media/releases";
import type { FileNow, TitleNow } from "@/lib/media/replacements/current";

/** `season`: a whole season for one episode; `missing`: episodes it would replace aren't in it; `more`: one episode, but it holds others. */
export type EpisodeGap = "season" | "missing" | "more";

export function missingEpisodes(target: MonitorTarget, covers: Covers, now: TitleNow, files: FileNow[]): EpisodeGap | null {
  if (target.kind === "movie") return null;
  if (target.episodes && covers.fullSeason) return "season";
  if (covers.fullSeason || (covers.fullSeason === undefined && covers.episodes.length === 0)) return null;
  const held = new Set(files.flatMap((f) => f.episodeIds));
  const needed = now.episodes.filter((e) => held.has(e.id)).map((e) => e.number);
  // An episode search can answer with a release that names no number.
  const has = new Set(covers.episodes.length > 0 ? covers.episodes : (target.episodes ?? []));
  if (!needed.every((n) => has.has(n))) return "missing";
  // For one episode, more than its file holds now would be refused at the import.
  return target.episodes && [...has].some((n) => !needed.includes(n)) ? "more" : null;
}
