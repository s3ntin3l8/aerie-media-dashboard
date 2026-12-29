// ============================================================
// AERIE — Bazarr: the subtitles of one title, and searching for one (server-only)
// API as of Bazarr 1.4.5 – 1.5.6 (bazarr/api/{movies,episodes,system}):
//  - the key goes in X-API-KEY;
//  - PATCH …/subtitles takes its fields as query or form values, `hi` and
//    `forced` as "true"/"false";
//  - up to 1.5.3 it searches before it answers (204, or 409 when the file
//    can't be saved). From 1.5.4 it only queues a job and answers 204 at
//    once, so the job list says when the search is over.
// ============================================================
import "server-only";
import { IntegrationError } from "../http";
import { serviceClient } from "../serviceClient";

const READ_TIMEOUT_MS = 8_000;

export interface BazarrLanguage {
  name?: string;
  code2?: string;
  forced?: boolean | string;
  hi?: boolean | string;
}

export interface BazarrMovie {
  radarrId: number;
  title?: string;
  subtitles?: BazarrLanguage[];
  missing_subtitles?: BazarrLanguage[];
}

export interface BazarrEpisode {
  sonarrSeriesId: number;
  sonarrEpisodeId: number;
  season: number;
  episode: number;
  subtitles?: BazarrLanguage[];
  missing_subtitles?: BazarrLanguage[];
}

export type BazarrTarget = { radarrId: number } | { seriesId: number; episodeId: number };

async function request(timeoutMs: number) {
  const { baseUrl, apiKey, json, raw } = await serviceClient("bazarr");
  const opts = { headers: { "X-API-KEY": apiKey }, timeoutMs };
  return {
    get: <T>(path: string) => json<T>(`${baseUrl}${path}`, opts),
    patch: (path: string) => json<unknown>(`${baseUrl}${path}`, { ...opts, method: "PATCH" }),
    raw: (path: string) => raw(`${baseUrl}${path}`, opts),
  };
}

/** Undefined when Bazarr doesn't list the movie (it has no file, or Bazarr hasn't seen it). */
export async function bazarrMovie(radarrId: number, timeoutMs = READ_TIMEOUT_MS): Promise<BazarrMovie | undefined> {
  const api = await request(timeoutMs);
  const answer = await api.get<{ data?: BazarrMovie[] }>(`/api/movies?radarrid%5B%5D=${radarrId}`);
  if (!Array.isArray(answer?.data)) throw new IntegrationError("bazarr", "unexpected answer");
  return answer.data.find((m) => m.radarrId === radarrId);
}

/** Every episode of one series that Bazarr lists. */
export async function bazarrEpisodes(seriesId: number, timeoutMs = READ_TIMEOUT_MS): Promise<BazarrEpisode[]> {
  const api = await request(timeoutMs);
  const answer = await api.get<{ data?: BazarrEpisode[] }>(`/api/episodes?seriesid%5B%5D=${seriesId}`);
  if (!Array.isArray(answer?.data)) throw new IntegrationError("bazarr", "unexpected answer");
  return answer.data.filter((e) => e.sonarrSeriesId === seriesId);
}

/** One episode, so that waiting for a search doesn't read the whole series again and again. */
export async function bazarrEpisode(seriesId: number, episodeId: number, timeoutMs = READ_TIMEOUT_MS): Promise<BazarrEpisode | undefined> {
  const api = await request(timeoutMs);
  const answer = await api.get<{ data?: BazarrEpisode[] }>(`/api/episodes?seriesid%5B%5D=${seriesId}&episodeid%5B%5D=${episodeId}`);
  if (!Array.isArray(answer?.data)) throw new IntegrationError("bazarr", "unexpected answer");
  return answer.data.find((e) => e.sonarrSeriesId === seriesId && e.sonarrEpisodeId === episodeId);
}

/** Ask for one subtitle. `timeoutMs` is how long an older Bazarr may take to search. */
export async function bazarrDownloadSubtitle(
  target: BazarrTarget,
  language: { code2: string; forced: boolean; hi: boolean },
  timeoutMs: number,
): Promise<void> {
  const q = new URLSearchParams({
    ...("radarrId" in target
      ? { radarrid: String(target.radarrId) }
      : { seriesid: String(target.seriesId), episodeid: String(target.episodeId) }),
    language: language.code2,
    forced: String(language.forced),
    hi: String(language.hi),
  });
  const api = await request(timeoutMs);
  await api.patch(`/api/${"radarrId" in target ? "movies" : "episodes"}/subtitles?${q}`);
}

export interface BazarrJob {
  id: number;
  name: string;
}

/** The jobs waiting or running; null when this Bazarr has no job list. */
export async function bazarrOpenJobs(timeoutMs = READ_TIMEOUT_MS): Promise<BazarrJob[] | null> {
  const api = await request(timeoutMs);
  const res = await api.raw("/api/system/jobs");
  if (res.status === 404) return null;
  if (!res.ok) throw new IntegrationError("bazarr", `HTTP ${res.status} for the job list`, res.status);
  let body: { data?: { job_id?: number; job_name?: string; status?: string }[] };
  try {
    body = await res.json();
  } catch {
    // Older versions answer an unknown address with their web page.
    return null;
  }
  if (!Array.isArray(body?.data)) return null;
  return body.data
    .filter((j) => j.status === "pending" || j.status === "running")
    .map((j) => ({ id: j.job_id ?? 0, name: j.job_name ?? "" }));
}
