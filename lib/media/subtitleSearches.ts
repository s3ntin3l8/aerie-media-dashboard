// ============================================================
// AERIE — the subtitle searches under way and just finished (server-only)
// A search runs on after the action has answered, so the page stays
// usable and a person who comes back still sees it. One per title,
// episode and language: a second tap joins the first.
// ============================================================
import "server-only";
import { bustCache } from "@/lib/integrations/clients/cache";
import {
  bazarrDownloadSubtitle,
  bazarrEpisode,
  bazarrMovie,
  bazarrOpenJobs,
  type BazarrTarget,
} from "@/lib/integrations/clients/bazarrSubtitles";
import { IntegrationError } from "@/lib/integrations/http";
import { bustTitle } from "@/lib/media/title";
import { missingOf, type Missing, type FoundItem } from "@/lib/media/subtitles";
import type { SubtitleRequest, SubtitleSearch } from "@/lib/media/subtitleTypes";
import type { TitleKind } from "@/lib/media/titleTypes";

export const SEARCH_LIMIT_MS = 60_000;
const POLL_MS = 2_000;
const KEEP_MS = 5 * 60_000;

export interface SearchEntry extends SubtitleSearch {
  kind: TitleKind;
  id: number;
  season?: number;
  /** When it ended; unset while it runs. */
  endedAt?: number;
}

// One map per process: Next loads actions and route handlers as separate modules.
const shared = globalThis as typeof globalThis & { __aerieSubtitleSearches?: Map<string, SearchEntry> };
const searches = (shared.__aerieSubtitleSearches ??= new Map());

const keyOf = (r: SubtitleRequest) => [r.kind, r.id, r.season ?? "", r.episode ?? "", r.language].join(":");

function sweep() {
  for (const [key, s] of searches) if (s.endedAt != null && Date.now() - s.endedAt > KEEP_MS) searches.delete(key);
}

export function searchesFor(kind: TitleKind, id: number, season?: number): SearchEntry[] {
  sweep();
  return [...searches.values()].filter((s) => s.kind === kind && s.id === id && s.season === season);
}

/** Null when this search is already running; otherwise it is claimed, before anything is awaited. */
export function claimSearch(r: SubtitleRequest): SearchEntry | null {
  sweep();
  const key = keyOf(r);
  if (searches.get(key)?.state === "searching") return null;
  const entry: SearchEntry = {
    kind: r.kind,
    id: r.id,
    season: r.season,
    episode: r.episode,
    key: r.language,
    name: "",
    state: "searching",
  };
  searches.set(key, entry);
  return entry;
}

/** For a claim that never became a search. */
export function dropSearch(r: SubtitleRequest): void {
  searches.delete(keyOf(r));
}

export function clearSearches(): void {
  searches.clear();
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Read again: is the language no longer missing? Undefined when Bazarr couldn't say. */
async function arrived(target: BazarrTarget, language: string): Promise<boolean | undefined> {
  try {
    const record =
      "radarrId" in target ? await bazarrMovie(target.radarrId) : await bazarrEpisode(target.seriesId, target.episodeId);
    return record ? !missingOf(record.missing_subtitles).some((m) => m.key === language) : undefined;
  } catch (e) {
    console.warn(`[subtitles] bazarr: ${e instanceof Error ? e.message : String(e)}`);
    return undefined;
  }
}

/**
 * The ids of Bazarr's open search jobs for this language; a job is named "Searching subtitles"
 * while it waits, then "Searching DE:HI for …". Empty without a job list, undefined when it
 * couldn't be read.
 */
async function searchJobs(language: Missing): Promise<number[] | undefined> {
  const code = `${language.code2}${language.hi ? ":hi" : language.forced ? ":forced" : ""}`.toUpperCase();
  try {
    const jobs = (await bazarrOpenJobs()) ?? [];
    return jobs.filter((j) => j.name === "Searching subtitles" || j.name.startsWith(`Searching ${code} for `)).map((j) => j.id);
  } catch {
    return undefined;
  }
}

/**
 * Search, then wait until Bazarr is done and read the title again. "still" when that takes
 * longer than the limit. Throws when Bazarr refuses (409: the file couldn't be saved).
 */
export async function runSearch(
  r: SubtitleRequest,
  item: FoundItem,
  language: Missing,
): Promise<"found" | "none" | "still"> {
  // Jobs that were there before are someone else's search.
  const before = new Set(await searchJobs(language));
  // Ours: what is new at the first look afterwards.
  let ours: Set<number> | undefined;
  const deadline = Date.now() + SEARCH_LIMIT_MS;
  let timedOut = false;
  try {
    await bazarrDownloadSubtitle(item.target, language, SEARCH_LIMIT_MS);
  } catch (e) {
    // No answer within the limit isn't a failure: an older Bazarr is still searching.
    if (!(e instanceof IntegrationError) || e.status != null || Date.now() < deadline) throw e;
    timedOut = true;
  }

  for (;;) {
    // The jobs first: once ours is gone, the record read after it is current.
    const jobs = await searchJobs(language);
    if (jobs && !ours) ours = new Set(jobs.filter((id) => !before.has(id)));
    const open = jobs?.some((id) => ours?.has(id));
    const here = await arrived(item.target, r.language);
    if (here) {
      bustTitle(r.kind, r.id);
      bustCache("bazarr:wanted");
      return "found";
    }
    if (open === false && here === false && !timedOut) return "none";
    if (Date.now() + POLL_MS >= deadline) return "still";
    await sleep(POLL_MS);
  }
}
