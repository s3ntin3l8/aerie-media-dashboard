// ============================================================
// AERIE — the library index (server-only)
// Radarr and Sonarr only hand out their whole library at once, so a
// slim copy is kept for 5 minutes and searched, filtered and paged
// here. Keys start with libraryKey(), so bustLibrary() clears them.
// Callers check `library` read, and pass whether the person may write.
// ============================================================
import "server-only";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { hiddenServices, neutralArtwork, tagFor } from "@/lib/data/redact";
import { arrGet, arrPoster, arrQualityProfileMap } from "@/lib/integrations/clients/arr";
import { cached } from "@/lib/integrations/clients/cache";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { countGenres, genreKey, genresOf, type Genre } from "@/lib/media/genres";
import { libraryKey } from "@/lib/media/libraryCache";
import {
  LIBRARY_DIRS,
  LIBRARY_FILTERS,
  LIBRARY_KINDS,
  LIBRARY_SORTS,
  MAX_PAGE_SIZE,
  PAGE_SIZE,
  type LibraryCounts,
  type LibraryEntry,
  type LibraryEntryState,
  type LibraryFilter,
  type LibraryKind,
  type LibraryPage,
  type LibraryQuery,
  type LibrarySource,
} from "@/lib/media/libraryTypes";
import { plain } from "@/lib/searchView";
import type { AppUser } from "@/lib/types";

type ArrId = "radarr" | "sonarr";
const SERVICE_OF: Record<LibraryKind, ArrId> = { movie: "radarr", series: "sonarr" };
const PLAIN_NAMES: Record<LibraryKind, string> = { movie: "Movies", series: "Series" };

const TTL_MS = 5 * 60_000;
const TIMEOUT_MS = 30_000;
/** How long a stale copy waits for its refresh, so that `ok` tells how the service is now. */
const STALE_WAIT_MS = 2_000;
const CUTOFF_PAGE_SIZE = 1000;
const CUTOFF_MAX_PAGES = 50;
const FILE_READS = 8;
const FILE_WAIT_MS = 3_000;
const MAX_QUERY = 200;

// ── The query ───────────────────────────────────────────────

const oneOf = <T extends string>(list: readonly T[], value: string): value is T => (list as readonly string[]).includes(value);
const count = (value: string, max: number) => (/^\d{1,7}$/.test(value) && Number(value) >= 1 && Number(value) <= max ? Number(value) : null);

/** The query of GET /api/library, or null for any value it doesn't know. */
export function parseLibraryQuery(params: URLSearchParams): LibraryQuery | null {
  const kind = params.get("kind");
  const filter = params.get("filter");
  const sort = params.get("sort") ?? "title";
  const dir = params.get("dir") ?? (sort === "title" ? "asc" : "desc");
  const q = params.get("q")?.trim() ?? "";
  const genre = genreKey(params.get("genre") ?? "");
  const page = count(params.get("page") ?? "1", 1_000_000);
  const pageSize = count(params.get("pageSize") ?? String(PAGE_SIZE), MAX_PAGE_SIZE);
  if (kind !== null && !oneOf(LIBRARY_KINDS, kind)) return null;
  if (filter !== null && !oneOf(LIBRARY_FILTERS, filter)) return null;
  if (!oneOf(LIBRARY_SORTS, sort) || !oneOf(LIBRARY_DIRS, dir) || page === null || pageSize === null || q.length > MAX_QUERY || genre.length > MAX_QUERY) return null;
  return { ...(kind ? { kind } : {}), ...(filter ? { filter } : {}), ...(q ? { q } : {}), ...(genre ? { genre } : {}), sort, dir, page, pageSize };
}

/** What needs `library` write: it would tell what a reader's entries leave out. */
export const needsWrite = (query: LibraryQuery): boolean =>
  query.filter === "cutoff" || query.filter === "unmonitored" || query.sort === "size";

// ── Kept copies ─────────────────────────────────────────────

interface Kept<T> {
  value: T;
  at: number;
}

// One store per process, as the cache it sits beside.
const shared = globalThis as typeof globalThis & {
  __aerieLibrary?: { failed: Set<string>; latest: Map<string, Promise<Kept<unknown>>> };
};
const { failed, latest } = (shared.__aerieLibrary ??= { failed: new Set(), latest: new Map() });

/** A cached read that also says whether the service answered the last time it was asked. */
async function keep<T>(key: string, fetch: () => Promise<T>): Promise<{ value: T | null; ok: boolean }> {
  try {
    let hit = await cached<Kept<T>>(key, TTL_MS, () => {
      const run = fetch().then(
        (value) => {
          failed.delete(key);
          return { value, at: Date.now() };
        },
        (e: unknown) => {
          failed.add(key);
          console.warn(`[library] ${e instanceof Error ? e.message : String(e)}`);
          throw e;
        },
      );
      latest.set(key, run);
      return run;
    });
    // The cache hands out an old copy at once, and keeps doing so when the service is down.
    if (Date.now() - hit.at >= TTL_MS) {
      const refresh = latest.get(key) as Promise<Kept<T>> | undefined;
      hit = (await within(refresh?.catch(() => undefined), STALE_WAIT_MS)) ?? hit;
    }
    return { value: hit.value, ok: !failed.has(key) };
  } catch {
    return { value: null, ok: false };
  }
}

/** `promise`, or undefined when it takes longer than `ms`. */
async function within<T>(promise: Promise<T> | undefined, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((done) => {
    timer = setTimeout(() => done(undefined), ms);
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

// ── The index ───────────────────────────────────────────────

/** An entry as it is kept: everything, plus what searching and reading need. */
interface Indexed extends LibraryEntry {
  recordId: number;
  sortKey: string;
  search: string;
  hasFiles: boolean;
  genres: Genre[];
  /** Files here: a movie's one, or a series' episodes. */
  files: number;
  /** How long they take to watch. 0 when the service doesn't say. */
  minutes: number;
  /** Series only, where Sonarr knows it: what Overseerr goes by. */
  seriesTmdbId?: number;
}

interface ArrTitle {
  id?: number;
  tmdbId?: number;
  tvdbId?: number;
  title?: string;
  sortTitle?: string;
  originalTitle?: string;
  year?: number;
  added?: string;
  monitored?: boolean;
  qualityProfileId?: number;
  /** Minutes: of the movie, or of one episode. */
  runtime?: number;
  genres?: string[];
  images?: { coverType: string; remoteUrl?: string; url?: string }[];
}

interface ArrMovie extends ArrTitle {
  hasFile?: boolean;
  isAvailable?: boolean;
  sizeOnDisk?: number;
  movieFile?: { qualityCutoffNotMet?: boolean; quality?: { quality?: { resolution?: number } } };
}

interface ArrShow extends ArrTitle {
  previousAiring?: string;
  statistics?: { episodeFileCount?: number; episodeCount?: number; sizeOnDisk?: number };
}

const height = (value: number | undefined) => (value ? `${value}p` : undefined);

function baseEntry(kind: LibraryKind, r: ArrTitle & { id: number }, profiles: Record<number, string>) {
  const service = SERVICE_OF[kind];
  const title = r.title ?? "Untitled";
  const sortTitle = r.sortTitle || title.toLowerCase();
  const art = arrPoster(service, { images: (r.images ?? []).filter((i) => i.coverType === "poster") });
  return {
    kind,
    serviceId: service,
    recordId: r.id,
    title,
    sortTitle,
    originalTitle: r.originalTitle && r.originalTitle !== title ? r.originalTitle : undefined,
    year: r.year || undefined,
    poster: art?.startsWith("/api/artwork?") ? `${art}&size=small` : undefined,
    added: r.added,
    genres: genresOf(r.genres),
    monitored: Boolean(r.monitored),
    qualityProfile: r.qualityProfileId == null ? undefined : profiles[r.qualityProfileId],
    sortKey: plain(sortTitle),
    search: `${plain(title)}\n${plain(r.originalTitle ?? "")}\n${title.toLowerCase()}`,
  };
}

function movieState(m: ArrMovie): LibraryEntryState {
  if (m.hasFile) return "complete";
  if (!m.monitored) return "unmonitored";
  return m.isAvailable === false ? "unreleased" : "missing";
}

function seriesState(s: ArrShow): LibraryEntryState {
  const have = s.statistics?.episodeFileCount ?? 0;
  // What Sonarr counts: the aired episodes it follows, and those already here.
  const wanted = s.statistics?.episodeCount ?? 0;
  if (have > 0) return have >= wanted ? "complete" : "partial";
  if (!s.monitored) return "unmonitored";
  if (wanted > 0) return "missing";
  // Nothing counted: not aired yet, or aired and no season followed.
  return s.previousAiring ? "unmonitored" : "unreleased";
}

/** The state, and for a partly-here series how much of it. */
function seriesProgress(s: ArrShow): Pick<LibraryEntry, "state" | "episodes"> {
  const state = seriesState(s);
  if (state !== "partial") return { state };
  return { state, episodes: { have: s.statistics?.episodeFileCount ?? 0, wanted: s.statistics?.episodeCount ?? 0 } };
}

const profileNames = (service: ArrId) => arrQualityProfileMap(service).catch(() => ({}) as Record<number, string>);

type Usable<T> = T & { id: number };

async function movieIndex(): Promise<Indexed[]> {
  const [movies, profiles] = await Promise.all([arrGet<ArrMovie[]>("radarr", "/api/v3/movie", TIMEOUT_MS), profileNames("radarr")]);
  return movies
    .filter((m): m is Usable<ArrMovie> => Boolean(m.id && m.tmdbId))
    .map((m) => ({
      ...baseEntry("movie", m, profiles),
      tmdbId: m.tmdbId,
      sizeBytes: m.sizeOnDisk ?? 0,
      resolution: height(m.movieFile?.quality?.quality?.resolution),
      belowCutoff: Boolean(m.movieFile?.qualityCutoffNotMet),
      state: movieState(m),
      hasFiles: Boolean(m.hasFile),
      files: m.hasFile ? 1 : 0,
      minutes: m.hasFile ? (m.runtime ?? 0) : 0,
    }));
}

async function seriesIndex(): Promise<Indexed[]> {
  const [shows, profiles] = await Promise.all([arrGet<ArrShow[]>("sonarr", "/api/v3/series", TIMEOUT_MS), profileNames("sonarr")]);
  return shows
    .filter((s): s is Usable<ArrShow> => Boolean(s.id && s.tvdbId))
    .map((s) => ({
      ...baseEntry("series", s, profiles),
      tvdbId: s.tvdbId,
      seriesTmdbId: s.tmdbId || undefined,
      sizeBytes: s.statistics?.sizeOnDisk ?? 0,
      ...seriesProgress(s),
      hasFiles: (s.statistics?.episodeFileCount ?? 0) > 0,
      files: s.statistics?.episodeFileCount ?? 0,
      minutes: (s.statistics?.episodeFileCount ?? 0) * (s.runtime ?? 0),
    }));
}

/** The series with an episode below its cutoff; Sonarr only lists them episode by episode. */
async function cutoffSeries(): Promise<Set<number>> {
  const ids = new Set<number>();
  for (let page = 1; page <= CUTOFF_MAX_PAGES; page++) {
    const answer = await arrGet<{ totalRecords?: number; records?: { seriesId?: number }[] }>(
      "sonarr",
      `/api/v3/wanted/cutoff?page=${page}&pageSize=${CUTOFF_PAGE_SIZE}`,
      TIMEOUT_MS,
    );
    const records = answer.records ?? [];
    for (const r of records) if (r.seriesId) ids.add(r.seriesId);
    if (records.length === 0 || page * CUTOFF_PAGE_SIZE >= (answer.totalRecords ?? 0)) break;
  }
  return ids;
}

async function movies(): Promise<{ entries: Indexed[]; ok: boolean }> {
  const read = await keep(`${libraryKey("radarr")}index`, movieIndex);
  return { entries: read.value ?? [], ok: read.ok };
}

async function series(): Promise<{ entries: Indexed[]; ok: boolean }> {
  const [index, cutoff] = await Promise.all([
    keep(`${libraryKey("sonarr")}index`, seriesIndex),
    keep(`${libraryKey("sonarr")}cutoff`, cutoffSeries),
  ]);
  const entries = (index.value ?? []).map((e) => ({ ...e, belowCutoff: cutoff.value?.has(e.recordId) }));
  return { entries, ok: index.ok && cutoff.ok };
}

/** What another list needs to find its titles here. `ok` false: the list can't be trusted to be complete. */
export async function libraryTitles(kind: LibraryKind): Promise<{ titles: (Pick<LibraryEntry, "title" | "originalTitle" | "year" | "tmdbId" | "tvdbId"> & Pick<Indexed, "seriesTmdbId">)[]; ok: boolean }> {
  const services = await configured(await getServiceConfigs());
  if (!services.some((s) => s.kind === kind)) return { titles: [], ok: false };
  // The series index alone: a failing cutoff list says nothing about which series are here.
  const { value, ok } = await (kind === "movie" ? keep(`${libraryKey("radarr")}index`, movieIndex) : keep(`${libraryKey("sonarr")}index`, seriesIndex));
  return { titles: value ?? [], ok };
}

/** The movies for the collections. `movies` is null when none could ever be read; `ok` false: the last read failed. */
export async function libraryMovies(): Promise<{
  configured: boolean;
  ok: boolean;
  movies: (Pick<LibraryEntry, "title" | "year" | "poster" | "resolution"> & { tmdbId?: number; hasFile: boolean })[] | null;
}> {
  const services = await configured(await getServiceConfigs());
  if (!services.some((s) => s.kind === "movie")) return { configured: false, ok: true, movies: [] };
  const { value, ok } = await keep(`${libraryKey("radarr")}index`, movieIndex);
  return { configured: true, ok, movies: value && value.map((m) => ({ ...m, hasFile: m.hasFiles })) };
}

/** What "The library in numbers" counts of one title. */
export type StockTitle = Pick<Indexed, "genres" | "year" | "added" | "hasFiles" | "files" | "minutes" | "resolution" | "sizeBytes">;

/** Each configured service's titles, null when it can't be read: an old copy would count as the truth. */
export async function libraryStock(): Promise<{ kind: LibraryKind; titles: StockTitle[] | null }[]> {
  const services = await configured(await getServiceConfigs());
  return Promise.all(
    services.map(async ({ kind }) => {
      const { value, ok } = await (kind === "movie" ? keep(`${libraryKey("radarr")}index`, movieIndex) : keep(`${libraryKey("sonarr")}index`, seriesIndex));
      return { kind, titles: ok ? value : null };
    }),
  );
}

// ── Series resolution ───────────────────────────────────────

/**
 * Sonarr's series list says nothing about file quality, and it answers for one series at a time:
 * so only the series on the page are asked. What comes too late is there the next time.
 */
async function addResolutions(items: Indexed[]): Promise<void> {
  const queue = items.filter((e) => e.kind === "series" && e.hasFiles);
  // No new read is started once the page has stopped waiting: slow ones would pile up with every poll.
  const until = Date.now() + FILE_WAIT_MS;
  const readNext = async (): Promise<void> => {
    for (let entry = queue.shift(); entry && Date.now() < until; entry = queue.shift()) {
      const id = entry.recordId;
      const best = await cached(`${libraryKey("sonarr")}files:${id}`, TTL_MS, async () => {
        const files = await arrGet<{ quality?: { quality?: { resolution?: number } } }[]>(
          "sonarr",
          `/api/v3/episodefile?seriesId=${id}`,
          TIMEOUT_MS,
        );
        return Math.max(0, ...files.map((f) => f.quality?.quality?.resolution ?? 0));
      }).catch(() => 0);
      entry.resolution = height(best);
    }
  };
  await within(Promise.all(Array.from({ length: FILE_READS }, readNext)), FILE_WAIT_MS);
}

// ── One page ────────────────────────────────────────────────

/** An entry as this person may know it. */
function seenBy(entry: Indexed, write: boolean): Indexed {
  if (write) return entry;
  const { sizeBytes: _size, monitored: _monitored, qualityProfile: _profile, belowCutoff: _cutoff, ...rest } = entry;
  return { ...rest, state: entry.state === "unmonitored" ? "missing" : entry.state };
}

const FILTERS: Record<LibraryFilter, (e: LibraryEntry) => boolean> = {
  missing: (e) => e.state === "missing" || e.state === "partial",
  cutoff: (e) => e.belowCutoff === true,
  // Also a series that is followed itself but none of whose aired seasons is: its state says so.
  unmonitored: (e) => e.monitored === false || e.state === "unmonitored",
};

function countsOf(entries: Indexed[], write: boolean): LibraryCounts {
  const of = (filter: LibraryFilter) => entries.filter(FILTERS[filter]).length;
  return { all: entries.length, missing: of("missing"), ...(write ? { cutoff: of("cutoff"), unmonitored: of("unmonitored") } : {}) };
}

const compare = <T extends string | number>(a: T, b: T) => (a < b ? -1 : a > b ? 1 : 0);

function sorted(entries: Indexed[], { sort, dir }: LibraryQuery): Indexed[] {
  const sign = dir === "asc" ? 1 : -1;
  const value = (e: Indexed): string | number | undefined =>
    sort === "title" ? e.sortKey : sort === "added" ? e.added : sort === "year" ? e.year : e.sizeBytes;
  return [...entries].sort((a, b) => {
    const left = value(a);
    const right = value(b);
    // Without the value: last, in either direction.
    const order =
      left === undefined || right === undefined ? Number(left === undefined) - Number(right === undefined) : sign * compare(left, right);
    // Then always the same way, so that pages never overlap.
    return order || compare(a.sortKey, b.sortKey) || compare(a.kind, b.kind) || compare(a.recordId, b.recordId);
  });
}

const inGenre = (entries: Indexed[], genre: string | undefined) => (genre ? entries.filter((e) => e.genres.some((g) => g.key === genre)) : entries);

function matching(entries: Indexed[], { kind, q, filter, genre }: LibraryQuery): Indexed[] {
  // A query of punctuation alone folds to nothing: then it is looked for as typed.
  const needle = q ? plain(q) || q.toLowerCase() : "";
  return inGenre(entries, genre).filter((e) => (!kind || e.kind === kind) && (!filter || FILTERS[filter](e)) && (!needle || e.search.includes(needle)));
}

type Configs = Awaited<ReturnType<typeof getServiceConfigs>>;

/** A switched-off or unconfigured service is not asked. */
async function configured(configs: Configs): Promise<{ kind: LibraryKind; id: ArrId; name: string }[]> {
  const found = await Promise.all(
    LIBRARY_KINDS.map(async (kind) => {
      const id = SERVICE_OF[kind];
      const config = configs.find((c) => c.id === id);
      return config?.active && (await getServiceSecret(id)) != null ? { kind, id, name: config.name } : null;
    }),
  );
  return found.filter((s) => s !== null);
}

export async function getLibrary(query: LibraryQuery, user: Pick<AppUser, "role" | "groups">, write: boolean): Promise<LibraryPage> {
  const configs = await getServiceConfigs();
  const services = await configured(configs);
  const reads = await Promise.all(services.map(async (s) => ({ ...s, ...(await (s.kind === "movie" ? movies() : series())) })));
  const of = (kind: LibraryKind) => (reads.find((r) => r.kind === kind)?.entries ?? []).map((e) => seenBy(e, write));
  const all = { movie: of("movie"), series: of("series") };

  const found = sorted(matching([...all.movie, ...all.series], query), query);
  const start = (query.page - 1) * query.pageSize;
  // Copies: what is added to them must not stay in the index.
  const shown = found.slice(start, start + query.pageSize).map((e) => ({ ...e }));
  await addResolutions(shown);

  const page: LibraryPage = {
    items: shown.map(({ recordId: _id, sortKey: _key, search: _search, hasFiles: _files, genres: _genres, files: _count, minutes: _minutes, seriesTmdbId: _tmdb, ...entry }) => entry),
    total: found.length,
    page: query.page,
    pageSize: query.pageSize,
    counts: { movie: countsOf(inGenre(all.movie, query.genre), write), series: countsOf(inGenre(all.series, query.genre), write) },
    genres: countGenres(query.kind ? all[query.kind] : [...all.movie, ...all.series]),
    sources: reads.map(({ id, kind, name, ok }): LibrarySource => ({ id, kind, name, ok })),
  };
  return user.role === "admin" ? page : forMember(page, configs, user);
}

/** Titles of a hidden service stay, without anything that says which service they are from. */
async function forMember(page: LibraryPage, configs: Configs, user: Pick<AppUser, "role" | "groups">): Promise<LibraryPage> {
  const hidden = hiddenServices(configs, await getServiceAccess(user));
  return neutralArtwork({
    ...page,
    items: page.items.map((e) => ({ ...e, serviceId: tagFor(e.serviceId, hidden) })),
    sources: page.sources.map((s) => (hidden.has(s.id) ? { ...s, id: tagFor(s.id, hidden), name: PLAIN_NAMES[s.kind] } : s)),
  });
}
