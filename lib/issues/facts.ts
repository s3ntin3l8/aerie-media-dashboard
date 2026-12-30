// ============================================================
// AERIE — what is known of a reported file (server-only)
// From Radarr/Sonarr, and Bazarr for subtitle files beside it. For an
// episode, that episode's file. Nothing readable: undefined, and
// nothing is claimed.
// ============================================================
import "server-only";
import { logText } from "@/lib/logText";
import { arrGet } from "@/lib/integrations/clients/arr";
import { cached } from "@/lib/integrations/clients/cache";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { readSubtitles } from "@/lib/media/subtitles";
import { fileOf, type ArrFile } from "@/lib/media/title";
import type { ProblemType, ReportFacts } from "@/lib/issues/types";
import type { TitleKind } from "@/lib/media/titleTypes";

const TIMEOUT_MS = 8_000;
/** A file changes rarely, and each open inbox asks for all of them every few seconds. */
const TTL = 5 * 60_000;

export interface Subject {
  kind: TitleKind;
  tmdbId?: number;
  tvdbId?: number;
  /** 0 for a movie or the whole series. */
  season: number;
  episode: number;
}

export interface FileFacts {
  facts?: ReportFacts;
  /** The files behind them: a claim about "the sound" needs each to agree. */
  files: { audio: string[]; subtitles: string[] }[];
  /** The arr's name of the title, for one Overseerr no longer has. */
  title?: string;
}

interface Read {
  title?: string;
  files: ArrFile[];
}

async function on(id: string) {
  return (await getServiceConfigs()).some((c) => c.id === id && c.active) && (await getServiceSecret(id)) != null;
}

async function readFiles({ kind, tmdbId, tvdbId, season, episode }: Subject): Promise<Read> {
  if (kind === "movie") {
    if (!tmdbId) return { files: [] };
    const [movie] = await arrGet<{ title?: string; movieFile?: ArrFile }[]>("radarr", `/api/v3/movie?tmdbId=${tmdbId}`, TIMEOUT_MS);
    return { title: movie?.title, files: movie?.movieFile ? [movie.movieFile] : [] };
  }
  if (!tvdbId) return { files: [] };
  const [series] = await arrGet<{ id: number; title?: string }[]>("sonarr", `/api/v3/series?tvdbId=${tvdbId}`, TIMEOUT_MS);
  if (!series) return { files: [] };
  if (season && episode) {
    const list = await arrGet<{ episodeNumber: number; episodeFile?: ArrFile }[]>(
      "sonarr",
      `/api/v3/episode?seriesId=${series.id}&seasonNumber=${season}&includeEpisodeFile=true`,
      TIMEOUT_MS,
    );
    const file = list.find((e) => e.episodeNumber === episode)?.episodeFile;
    return { title: series.title, files: file ? [file] : [] };
  }
  const all = await arrGet<(ArrFile & { seasonNumber?: number })[]>("sonarr", `/api/v3/episodefile?seriesId=${series.id}`, TIMEOUT_MS);
  return { title: series.title, files: season ? all.filter((f) => f.seasonNumber === season) : all };
}

/**
 * The subtitles Bazarr sees, inside the file and beside it. null: Bazarr isn't set up.
 * undefined: it should know and didn't say (or the report isn't about one file).
 */
async function bazarrSubtitles({ kind, tmdbId, tvdbId, season, episode }: Subject): Promise<string[] | null | undefined> {
  const id = kind === "movie" ? tmdbId : tvdbId;
  if (!id) return null;
  if (!(await on("bazarr"))) return null;
  if (kind === "series" && !(season && episode)) return undefined;
  const read = await readSubtitles(kind, id, kind === "series" ? season : undefined);
  if (read.state === "off") return null;
  if (read.state === "down") return undefined;
  return read.items.find((i) => kind === "movie" || i.episode === episode)?.has;
}

const union = (lists: string[][]) => [...new Set(lists.flat())];

async function read(subject: Subject): Promise<FileFacts> {
  if (!(await on(subject.kind === "movie" ? "radarr" : "sonarr"))) return { files: [] };
  const found = await readFiles(subject);
  if (found.files.length === 0) return { files: [], title: found.title };
  const parsed = found.files.map((f) => ({ ...fileOf(f), known: f.mediaInfo != null }));
  const beside = await bazarrSubtitles(subject);
  // A file without media info says nothing about its tracks.
  const known = parsed.every((f) => f.known);
  const inside = union(parsed.map((f) => f.subtitles));
  const subtitles = beside === undefined ? (inside.length > 0 ? inside : undefined) : union([inside, beside ?? []]);
  const count = new Map<string | undefined, number>();
  for (const f of parsed) count.set(f.quality, (count.get(f.quality) ?? 0) + 1);
  const agreed = (pick: (f: (typeof parsed)[number]) => string | undefined) => (known && parsed.every((f) => pick(f) === pick(parsed[0])) ? pick(parsed[0]) : undefined);
  return {
    title: found.title,
    files: known ? parsed.map((f) => ({ audio: f.audioLanguages, subtitles: f.subtitles })) : [],
    facts: {
      quality: [...count].sort((a, b) => b[1] - a[1])[0][0],
      sizeBytes: found.files.reduce((n, f) => n + (f.size ?? 0), 0) || undefined,
      audioLanguages: known ? union(parsed.map((f) => f.audioLanguages)) : [],
      sharedLanguages: known ? parsed[0].audioLanguages.filter((l) => parsed.every((f) => f.audioLanguages.includes(l))) : undefined,
      picture: agreed((f) => f.dynamicRange),
      sound: agreed((f) => f.sound),
      // Unread is not "none".
      subtitles: known || subtitles?.length ? subtitles : undefined,
    },
  };
}

export async function reportedFile(subject: Subject): Promise<FileFacts> {
  const { kind, tmdbId, tvdbId, season, episode } = subject;
  try {
    return await cached(`report:file:${kind}:${tmdbId}:${tvdbId}:${season}:${episode}`, TTL, () => read(subject));
  } catch (e) {
    console.warn(`[reports] file not read: ${logText(e)}`);
    return { files: [] };
  }
}

/**
 * What the facts show about the complaint, never what the person wanted: sound, when every file has
 * the same single language; subtitles, when there are none at all.
 */
export function findingOf(type: ProblemType, { files, facts }: FileFacts): string | undefined {
  if (files.length === 0 || !facts) return undefined;
  if (type === "sound") {
    const only = facts.audioLanguages;
    return only.length === 1 && files.every((f) => f.audio.length === 1) ? `Only ${only[0]} sound` : undefined;
  }
  if (type === "subtitles" && facts.subtitles?.length === 0) return "No subtitles";
  return undefined;
}
