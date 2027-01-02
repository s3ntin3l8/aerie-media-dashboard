// ============================================================
// AERIE — where each request stands (server-only)
// A request, its release dates, its files and its downloads become
// one state. What can't be read is unknown, never "nothing found":
// then the last certain state stands.
// ============================================================
import "server-only";
import { DAY_MS } from "@/lib/days";
import { seasonSharpness } from "@/lib/media/fileWords";
import type { MovieFacts, SeasonFacts, SeriesFacts } from "@/lib/media/requestFacts";
import type { EpisodeFile } from "@/lib/media/episodeFiles";
import type { Downloads } from "@/lib/media/downloadTypes";
import { requestGroup, type MyRequest, type RequestState, type SeasonProgress } from "@/lib/media/requestStatusTypes";
import type { MediaRequest } from "@/lib/types";

export const HARD_AFTER_MS = 7 * DAY_MS;
export const SHOWN_FOR_MS = 30 * DAY_MS;

export interface Facts {
  movies: Map<number, MovieFacts> | null;
  series: SeriesFacts[] | null;
  downloads: Downloads | null;
  /** Episode files by Sonarr's series id; a series not in it wasn't read. */
  files?: Map<number, EpisodeFile[]>;
}

export interface Decision {
  decision: "approved" | "declined";
  reason?: string | null;
  at: Date;
}

type Standing = Pick<MyRequest, "state" | "releaseDay" | "pct" | "etaSec" | "episodes" | "seasonDetails">;

/** The last certain standing per request, while its Overseerr status stays the same. */
const certain = new Map<string, { status: MediaRequest["status"]; standing: Standing }>();
const CERTAIN_MAX = 2000;

export function forgetRequestStates(): void {
  certain.clear();
}

function remember(r: MediaRequest, standing: Standing): Standing {
  if (certain.size >= CERTAIN_MAX && !certain.has(r.id)) certain.delete(certain.keys().next().value!);
  // A time left is only true when it is read.
  const { etaSec: _eta, pct: _pct, ...kept } = standing;
  certain.set(r.id, { status: r.status, standing: kept });
  return standing;
}

const time = (iso?: string) => (iso ? Date.parse(iso) : NaN);
const latest = (...isos: (string | undefined)[]) => Math.max(...isos.map(time).filter((t) => !Number.isNaN(t)), -Infinity);
const earliest = (isos: (string | undefined)[]) =>
  isos.filter((i): i is string => !Number.isNaN(time(i))).sort((a, b) => time(a) - time(b))[0];

const seriesOf = (r: Pick<MediaRequest, "arrId" | "tmdbId">, list: SeriesFacts[] | null): SeriesFacts | undefined =>
  list?.find((s) => s.id === r.arrId) ?? list?.find((s) => r.tmdbId != null && s.tmdbId === r.tmdbId);

/** The requested seasons as Sonarr has them; all of them when the request names none. */
function seasonsOf(r: Pick<MediaRequest, "arrId" | "tmdbId" | "seasons">, list: SeriesFacts[] | null): SeasonFacts[] | null {
  const found = seriesOf(r, list);
  if (!found) return null;
  return r.seasons?.length ? found.seasons.filter((s) => r.seasons!.includes(s.season)) : found.seasons;
}

function episodesOf(seasons: SeasonFacts[] | null): { episodes?: { have: number; total: number }; seasonDetails?: SeasonProgress[] } {
  if (!seasons?.length) return {};
  const have = seasons.reduce((sum, s) => sum + s.have, 0);
  const total = seasons.reduce((sum, s) => sum + s.total, 0);
  if (total === 0) return {};
  return { episodes: { have, total }, seasonDetails: seasons.map(({ season, have, total }) => ({ season, have, total })) };
}

/** Whether any of what was asked for is in the library, by what Sonarr and Radarr hold. */
export function someHere(r: Pick<MediaRequest, "kind" | "tmdbId" | "arrId" | "seasons">, facts: Facts): boolean {
  if (r.kind === "movie") return Boolean(r.tmdbId != null && facts.movies?.get(r.tmdbId)?.hasFile);
  return Boolean(seasonsOf(r, facts.series)?.some((s) => s.have > 0));
}

/** When the title could first be had, and whether that moment has passed. */
function releaseOf(r: MediaRequest, movie: MovieFacts | undefined, seasons: SeasonFacts[] | null, now: number): { out: boolean; day?: string; at?: string } {
  if (r.kind === "movie") {
    if (!movie) return { out: true };
    const home = earliest([movie.digitalRelease, movie.physicalRelease]);
    if (home) return time(home) > now ? { out: false, day: home } : { out: true, at: home };
    if (movie.isAvailable === false) return { out: false, day: time(movie.inCinemas) > now ? movie.inCinemas : undefined };
    return { out: true, at: movie.inCinemas };
  }
  if (!seasons?.length) return { out: true };
  const aired = latest(...seasons.map((s) => s.previousAiring));
  if (aired > -Infinity) return { out: true, at: new Date(aired).toISOString() };
  return { out: false, day: earliest(seasons.map((s) => s.nextAiring)) };
}

/** What the queue says about this title. */
function queued(r: MediaRequest, downloads: Downloads | null): Standing | "unknown" | null {
  const service = r.kind === "movie" ? "radarr" : "sonarr";
  if (!downloads?.sources.find((s) => s.id === service)?.ok) return "unknown";
  // Another season of the same show is somebody else's download.
  const wanted = (seasons?: number[]) => !r.seasons?.length || !seasons?.length || seasons.some((s) => r.seasons!.includes(s));
  const items = downloads.items.filter((i) => i.serviceId === service && r.tmdbId != null && i.tmdbId === r.tmdbId && wanted(i.seasons));
  if (items.length === 0) return null;
  const moving = items.filter((i) => i.state === "downloading" || i.state === "queued" || i.state === "importing");
  if (moving.length > 0) {
    const size = moving.reduce((sum, i) => sum + i.sizeBytes, 0);
    const left = moving.reduce((sum, i) => sum + i.leftBytes, 0);
    const etas = moving.filter((i) => i.state === "downloading").map((i) => i.etaSec ?? 0);
    const eta = Math.max(0, ...etas);
    return { state: "downloading", pct: size > 0 ? Math.round(((size - left) / size) * 100) : undefined, etaSec: eta || undefined };
  }
  // Held back: a delay rule, or the download client can't be reached. Neither says how it stands.
  return items.some((i) => i.state === "attention" || i.state === "paused") ? { state: "stuck" } : "unknown";
}

export function standingOf(r: MediaRequest, facts: Facts, now: number = Date.now()): Standing {
  if (r.status === "pending") return { state: "waiting" };
  if (r.status === "declined") return { state: "declined" };

  const movie = r.kind === "movie" && r.tmdbId != null ? facts.movies?.get(r.tmdbId) : undefined;
  const seasons = r.kind === "series" ? seasonsOf(r, facts.series) : null;
  const counts = episodesOf(seasons);

  if (r.status === "available" || movie?.hasFile) return remember(r, { state: "ready", ...counts });
  if (counts.episodes && counts.episodes.have > 0) {
    const { have, total } = counts.episodes;
    return remember(r, { state: have >= total ? "ready" : "partial", ...counts });
  }

  const queue = queued(r, facts.downloads);
  if (queue && queue !== "unknown") return remember(r, { ...queue, ...counts });
  // Overseerr could not hand it on.
  if (r.status === "failed") return { state: "stuck" };

  const readable = r.kind === "movie" ? facts.movies != null : facts.series != null;
  const release = releaseOf(r, movie, seasons, now);
  if (readable && !release.out) return remember(r, { state: "release", releaseDay: release.day });
  if (!readable || queue === "unknown") {
    const last = certain.get(r.id);
    if (last?.status === r.status) return last.standing;
    return { state: r.partial ? "partial" : "approved" };
  }
  // Counted from the release, or from the approval when that came later.
  const since = release.at ? latest(release.at, r.modified) : NaN;
  const state: RequestState = now - since > HARD_AFTER_MS ? "hard" : "looking";
  return remember(r, { state, ...counts });
}

/** Ready and declined requests are old news after 30 days. */
function expired(r: MediaRequest, state: RequestState, facts: Facts, decision: Decision | undefined, now: number): boolean {
  let since: number;
  // An approval that was later taken back in Overseerr says nothing about when it was declined.
  if (state === "declined") since = decision?.decision === "declined" ? decision.at.getTime() : time(r.modified);
  else if (state === "ready") {
    // Movie and series ids overlap: only a movie may look itself up in Radarr's list.
    const file = r.kind === "movie" && r.tmdbId != null ? facts.movies?.get(r.tmdbId)?.fileAdded : undefined;
    const aired = r.kind === "series" ? (seasonsOf(r, facts.series) ?? []).map((s) => s.previousAiring) : [];
    since = latest(r.modified, r.addedAt, file, ...aired);
  } else return false;
  return now - since > SHOWN_FOR_MS;
}

const here = (state: RequestState) => state === "ready" || state === "partial";

/** Sonarr's ids of the series whose files say in which quality a listed request is here. */
export function seriesToRead(requests: MediaRequest[], listed: Pick<MyRequest, "id" | "state">[], list: SeriesFacts[] | null): number[] {
  const wanted = new Set(listed.filter((i) => here(i.state)).map((i) => i.id));
  const ids = requests.filter((r) => r.kind === "series" && wanted.has(r.id)).map((r) => seriesOf(r, list)?.id);
  return [...new Set(ids.filter((id): id is number => id != null))];
}

/**
 * In which quality the request is here. Apart from the standing, which is remembered: this is
 * only what the files say now.
 */
function qualityOf(r: MediaRequest, state: RequestState, facts: Facts): string | undefined {
  if (!here(state)) return undefined;
  if (r.kind === "movie") return r.tmdbId != null ? facts.movies?.get(r.tmdbId)?.quality : undefined;
  const series = seriesOf(r, facts.series);
  const files = series && facts.files?.get(series.id);
  if (!files) return undefined;
  const seasons = new Set(seasonsOf(r, facts.series)?.map((s) => s.season));
  const words = seasonSharpness(files.filter((f) => seasons.has(f.season)).map((f) => f.sharpness));
  // It begins the line.
  return words && words[0].toUpperCase() + words.slice(1);
}

/** The list with the quality of its series, once their files are read: nothing else in it depends on them. */
export function withSeriesQuality(listed: MyRequest[], requests: MediaRequest[], facts: Facts): MyRequest[] {
  const byId = new Map(requests.map((r) => [r.id, r]));
  return listed.map((item) => {
    const r = item.kind === "series" && byId.get(item.id);
    return r ? { ...item, quality: qualityOf(r, item.state, facts) } : item;
  });
}

const ORDER = { ready: 0, way: 1, off: 2 } as const;

/**
 * The title was here and has been taken out since, and no file of it is left. When Radarr or
 * Sonarr can't be read that is unknown, so it isn't said.
 */
export function isRemoved(r: MediaRequest, facts: Facts): boolean {
  if (!r.gone) return false;
  if (r.kind === "movie") return facts.movies != null && !(r.tmdbId != null && facts.movies.get(r.tmdbId)?.hasFile);
  return facts.series != null && !seasonsOf(r, facts.series)?.some((s) => s.have > 0);
}

/**
 * Whether a request has left the current list for "Earlier". The one rule both lists use, so that
 * no request is in both or in neither.
 */
export function isEarlier(r: MediaRequest, state: RequestState, facts: Facts, decision: Decision | undefined, now: number = Date.now()): boolean {
  return isRemoved(r, facts) || expired(r, state, facts, decision, now);
}

/** The person's requests as the page shows them: ready, on their way, then declined. */
export function myRequestList(requests: MediaRequest[], facts: Facts, decisions: Map<number, Decision>, now: number = Date.now()): MyRequest[] {
  return requests
    .map((r) => {
      const standing = standingOf(r, facts, now);
      const stored = decisions.get(Number(r.id.replace(/^os-/, "")));
      const decision = stored?.decision === "declined" ? stored : undefined;
      return { r, standing, decision };
    })
    .filter(({ r, standing, decision }) => !isEarlier(r, standing.state, facts, decision, now))
    .sort((a, b) => ORDER[requestGroup(a.standing.state)] - ORDER[requestGroup(b.standing.state)] || latest(b.r.modified) - latest(a.r.modified) || 0)
    .map(({ r, standing, decision }) => ({
      id: r.id,
      title: r.title,
      kind: r.kind,
      year: r.year,
      art: r.art,
      overview: r.overview,
      tmdbId: r.tmdbId,
      seasons: r.seasons,
      asked: r.requested,
      askedAt: r.createdAt,
      plexUrl: r.plexUrl,
      jellyfinItemId: r.jellyfinItemId,
      ...standing,
      quality: qualityOf(r, standing.state, facts),
      reason: standing.state === "declined" ? decision?.reason || undefined : undefined,
    }));
}
