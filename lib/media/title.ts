// ============================================================
// AERIE — everything about one movie or series (server-only)
// The same answer for everyone, with real service ids, paths and
// every request: lib/media/titleViewer.ts shortens it before it
// is sent. Single records only, never the whole library.
// ============================================================
import "server-only";
import { IntegrationError } from "@/lib/integrations/http";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { serviceClient } from "@/lib/integrations/serviceClient";
import { bustCache, cached } from "@/lib/integrations/clients/cache";
import { arrGet, arrPoster, arrQualityProfileMap } from "@/lib/integrations/clients/arr";
import { getDownloads } from "@/lib/media/downloads";
import { hasCollectionPage } from "@/lib/media/collections";
import { languagesOf } from "@/lib/media/fileFacts";
import { extrasOf, type OverseerrExtras, type TitleExtras } from "@/lib/media/titleExtras";
import type { DownloadItem } from "@/lib/media/downloadTypes";
import type {
  LibraryState,
  TitleDetail,
  TitleEvent,
  TitleEventType,
  TitleFile,
  TitleKind,
  TitleLibrary,
  TitleSeason,
} from "@/lib/media/titleTypes";
import type { RequestStatus } from "@/lib/types";

type ArrId = "radarr" | "sonarr";

type Facts = Pick<
  TitleDetail,
  "title" | "year" | "runtime" | "overview" | "genres" | "studio" | "network" | "poster" | "background" | "releaseDates"
>;

export interface TitleRequestRecord {
  /** Overseerr's user id. */
  userId: number;
  name?: string;
  status: RequestStatus;
  createdAt?: string;
  is4k: boolean;
}

export interface FullTitle extends Facts, TitleExtras {
  kind: TitleKind;
  tmdbId?: number;
  tvdbId?: number;
  serviceId: ArrId;
  library: Omit<TitleLibrary, "download"> | null;
  libraryKnown: boolean;
  /** The *arr's address part of the record. */
  slug?: string;
  download?: DownloadItem;
  /** The film series a movie belongs to, only when it has a page here. */
  collection?: { tmdbId: number; name: string };
  requests: TitleRequestRecord[];
  history: TitleEvent[];
  plexUrl?: string;
  jellyfinItemId?: string;
  /** Ids of the services that didn't answer. */
  failed: string[];
}

const HISTORY_MAX = 25;
const FRESH_MS = 4_000;
/** Older than this is read again before answering, so a stale value never hides a failure for long. */
const STALE_MS = 20_000;
const TIMEOUT_MS = 8_000;

const PARTS = ["library", "lookup", "history", "request"] as const;

/** The cache keys of a title's reads; `id` is the TMDB id of a movie, the TVDB id of a series. */
export function titleCacheKeys(kind: TitleKind, id: number): Record<(typeof PARTS)[number], string> {
  const key = (part: string) => `title:${kind}:${id}:${part}`;
  return { library: key("library"), lookup: key("lookup"), history: key("history"), request: key("request") };
}

/** Call after changing a title, so the next read asks the services again. */
export function bustTitle(kind: TitleKind, id: number): void {
  const keys = titleCacheKeys(kind, id);
  for (const part of PARTS) bustCache(keys[part]);
}

async function share<T>(key: string, read: () => Promise<T>): Promise<T> {
  // Stamped when the answer arrives, so a slow read isn't old already.
  const get = () => cached(key, FRESH_MS, async () => {
    const value = await read();
    return { at: Date.now(), value };
  });
  let entry = await get();
  if (Date.now() - entry.at > STALE_MS) {
    bustCache(key);
    entry = await get();
  }
  return entry.value;
}

type Answer<T> = { ok: true; value: T } | { ok: false };

async function answer<T>(service: string, read: Promise<T>): Promise<Answer<T>> {
  try {
    return { ok: true, value: await read };
  } catch (e) {
    console.warn(`[title] ${service}: ${e instanceof Error ? e.message : String(e)}`);
    return { ok: false };
  }
}

/** "Not there" is an answer, not a failure. */
const orUnknown = <T>(read: Promise<T>): Promise<T | null> =>
  read.catch((e) => {
    if (e instanceof IntegrationError && e.status === 404) return null;
    throw e;
  });

// ── Radarr / Sonarr ─────────────────────────────────────────

export interface MediaInfo {
  audioCodec?: string;
  audioChannels?: number;
  audioLanguages?: string;
  subtitles?: string;
  resolution?: string;
  videoDynamicRange?: string;
  videoDynamicRangeType?: string;
}

export interface ArrFile {
  size?: number;
  customFormatScore?: number;
  quality?: { quality?: { name?: string; resolution?: number } };
  mediaInfo?: MediaInfo;
  sceneName?: string;
  relativePath?: string;
}

interface ArrRecord {
  id?: number;
  tmdbId?: number;
  tvdbId?: number;
  title?: string;
  titleSlug?: string;
  year?: number;
  runtime?: number;
  overview?: string;
  genres?: string[];
  studio?: string;
  network?: string;
  collection?: { tmdbId?: number; title?: string };
  images?: { coverType: string; remoteUrl?: string; url?: string }[];
  inCinemas?: string;
  digitalRelease?: string;
  physicalRelease?: string;
  firstAired?: string;
  nextAiring?: string;
  monitored?: boolean;
  hasFile?: boolean;
  qualityProfileId?: number;
  path?: string;
  sizeOnDisk?: number;
  movieFile?: ArrFile;
  statistics?: { sizeOnDisk?: number };
  seasons?: {
    seasonNumber: number;
    monitored?: boolean;
    statistics?: { episodeFileCount?: number; episodeCount?: number; totalEpisodeCount?: number; sizeOnDisk?: number };
  }[];
}

const arrOf = (kind: TitleKind): ArrId => (kind === "movie" ? "radarr" : "sonarr");

function factsOf(kind: TitleKind, r: ArrRecord): Facts {
  const service = arrOf(kind);
  const image = (type: string) => {
    const images = (r.images ?? []).filter((i) => i.coverType === type);
    const url = arrPoster(service, { images });
    return type === "fanart" && url?.startsWith("/api/artwork?") ? `${url}&kind=backdrop` : url;
  };
  return {
    title: r.title,
    year: r.year || undefined,
    runtime: r.runtime || undefined,
    overview: r.overview || undefined,
    genres: r.genres ?? [],
    ...(kind === "movie" ? { studio: r.studio || undefined } : { network: r.network || undefined }),
    poster: image("poster"),
    background: image("fanart"),
    releaseDates:
      kind === "movie"
        ? { inCinemas: r.inCinemas, digital: r.digitalRelease, physical: r.physicalRelease }
        : { firstAired: r.firstAired, nextAiring: r.nextAiring },
  };
}

function dynamicRange(info: MediaInfo): string {
  const type = info.videoDynamicRangeType ?? "";
  if (/\bDV\b|dolby/i.test(type)) return "Dolby Vision";
  if (/HDR10(Plus|\+)/i.test(type)) return "HDR10+";
  if (/HDR10/i.test(type)) return "HDR10";
  if (/HLG/i.test(type)) return "HLG";
  return type || info.videoDynamicRange ? "HDR" : "SDR";
}

export function fileOf(file: ArrFile): TitleFile {
  const info = file.mediaInfo;
  const quality = file.quality?.quality;
  const sound = [info?.audioCodec, info?.audioChannels ? info.audioChannels.toFixed(1) : undefined].filter(Boolean).join(" ");
  const height = quality?.resolution || Number(info?.resolution?.split("x")[1]) || undefined;
  return {
    quality: quality?.name,
    resolution: height ? `${height}p` : undefined,
    dynamicRange: info ? dynamicRange(info) : undefined,
    sound: sound || undefined,
    audioLanguages: languagesOf(info?.audioLanguages),
    subtitles: languagesOf(info?.subtitles),
  };
}

/** A series has many files: the most common quality, and the languages of all. */
function seriesFile(files: ArrFile[]): TitleFile | null {
  if (files.length === 0) return null;
  const count = new Map<string | undefined, number>();
  for (const f of files) count.set(f.quality?.quality?.name, (count.get(f.quality?.quality?.name) ?? 0) + 1);
  const [usual] = [...count].sort((a, b) => b[1] - a[1])[0];
  const all = files.map(fileOf);
  return {
    ...fileOf(files.find((f) => f.quality?.quality?.name === usual)!),
    audioLanguages: [...new Set(all.flatMap((f) => f.audioLanguages))],
    subtitles: [...new Set(all.flatMap((f) => f.subtitles))],
  };
}

function seasonsOf(r: ArrRecord): TitleSeason[] {
  return (r.seasons ?? [])
    .map((s) => ({
      number: s.seasonNumber,
      monitored: Boolean(s.monitored),
      episodeFileCount: s.statistics?.episodeFileCount ?? 0,
      episodeCount: s.statistics?.episodeCount ?? 0,
      totalEpisodeCount: s.statistics?.totalEpisodeCount ?? 0,
      sizeBytes: s.statistics?.sizeOnDisk ?? 0,
    }))
    .sort((a, b) => a.number - b.number);
}

/** Specials don't count. A season nobody follows is short when any of its episodes is missing. */
function seriesState(monitored: boolean, seasons: TitleSeason[]): LibraryState {
  const regular = seasons.filter((s) => s.number > 0);
  if (!regular.some((s) => s.episodeFileCount > 0)) return monitored ? "missing" : "unmonitored";
  const short = regular.some((s) => s.episodeFileCount < (s.monitored ? s.episodeCount : s.totalEpisodeCount));
  return short ? "partial" : "available";
}

const movieState = (r: ArrRecord): LibraryState => (r.hasFile ? "available" : r.monitored ? "missing" : "unmonitored");

interface LibraryRead {
  record: ArrRecord;
  library: Omit<TitleLibrary, "download">;
  /** The episode files didn't answer. */
  partly: boolean;
}

async function readLibrary(kind: TitleKind, id: number): Promise<LibraryRead | null> {
  const service = arrOf(kind);
  const path = kind === "movie" ? `/api/v3/movie?tmdbId=${id}` : `/api/v3/series?tvdbId=${id}`;
  const [record] = await arrGet<ArrRecord[]>(service, path, TIMEOUT_MS);
  if (!record) return null;

  const [profiles, files] = await Promise.all([
    share(`title:profiles:${service}`, () => arrQualityProfileMap(service)).catch(() => ({}) as Record<number, string>),
    kind === "series"
      ? answer(service, arrGet<ArrFile[]>("sonarr", `/api/v3/episodefile?seriesId=${record.id}`, TIMEOUT_MS))
      : null,
  ]);
  const seasons = kind === "series" ? seasonsOf(record) : undefined;
  let file: TitleFile | null = null;
  if (kind === "movie" && record.movieFile) {
    const { size, customFormatScore, sceneName, relativePath } = record.movieFile;
    file = { ...fileOf(record.movieFile), release: sceneName || relativePath, sizeBytes: size, score: customFormatScore };
  } else if (files?.ok) {
    file = seriesFile(files.value);
  }
  return {
    record,
    partly: files?.ok === false,
    library: {
      id: record.id,
      monitored: Boolean(record.monitored),
      qualityProfile: record.qualityProfileId == null ? undefined : profiles[record.qualityProfileId],
      path: record.path,
      sizeBytes: record.sizeOnDisk ?? record.statistics?.sizeOnDisk ?? 0,
      state: seasons ? seriesState(Boolean(record.monitored), seasons) : movieState(record),
      file,
      ...(seasons ? { seasons } : {}),
    },
  };
}

/** A title that isn't in the library, as Radarr/Sonarr know it. */
async function readLookup(kind: TitleKind, id: number): Promise<ArrRecord | null> {
  if (kind === "movie") {
    const found = await orUnknown(arrGet<ArrRecord>("radarr", `/api/v3/movie/lookup/tmdb?tmdbId=${id}`, TIMEOUT_MS));
    return found?.title ? found : null;
  }
  const found = await arrGet<ArrRecord[]>("sonarr", `/api/v3/series/lookup?term=tvdb:${id}`, TIMEOUT_MS);
  return found.find((s) => s.tvdbId === id) ?? null;
}

// ── History ─────────────────────────────────────────────────

const EVENTS: Record<string, TitleEventType> = {
  grabbed: "grabbed",
  downloadFolderImported: "imported",
  movieFolderImported: "imported",
  seriesFolderImported: "imported",
  downloadFailed: "failed",
  movieFileDeleted: "deleted",
  episodeFileDeleted: "deleted",
};

interface ArrHistoryRecord {
  id: number;
  eventType: string;
  date?: string;
  sourceTitle?: string;
  quality?: { quality?: { name?: string } };
  data?: { indexer?: string };
  episode?: { seasonNumber?: number; episodeNumber?: number };
}

const pad = (n: number) => String(n).padStart(2, "0");

async function readHistory(kind: TitleKind, recordId: number): Promise<TitleEvent[]> {
  const path =
    kind === "movie" ? `/api/v3/history/movie?movieId=${recordId}` : `/api/v3/history/series?seriesId=${recordId}&includeEpisode=true`;
  const records = await arrGet<ArrHistoryRecord[]>(arrOf(kind), path, TIMEOUT_MS);
  return records
    .filter((r) => Object.hasOwn(EVENTS, r.eventType))
    .map((r) => {
      const { seasonNumber, episodeNumber } = r.episode ?? {};
      return {
        id: r.id,
        event: EVENTS[r.eventType],
        when: r.date ?? "",
        release: r.sourceTitle,
        quality: r.quality?.quality?.name,
        indexer: r.data?.indexer,
        ...(seasonNumber != null && episodeNumber != null ? { episode: `S${pad(seasonNumber)}E${pad(episodeNumber)}` } : {}),
      };
    })
    .sort((a, b) => b.when.localeCompare(a.when))
    .slice(0, HISTORY_MAX);
}

// ── Overseerr ───────────────────────────────────────────────

interface OverseerrMedia extends OverseerrExtras {
  title?: string;
  releaseDate?: string;
  runtime?: number;
  overview?: string;
  genres?: { name: string }[];
  productionCompanies?: { name: string }[];
  posterPath?: string;
  backdropPath?: string;
  mediaInfo?: {
    status?: number;
    mediaUrl?: string;
    plexUrl?: string;
    jellyfinMediaId?: string;
    requests?: {
      status?: number;
      createdAt?: string;
      is4k?: boolean;
      requestedBy?: { id: number; displayName?: string; plexUsername?: string };
    }[];
  };
}

const readOverseerr = (kind: TitleKind, tmdbId: number): Promise<OverseerrMedia | null> =>
  orUnknown(
    serviceClient("overseerr").then(({ baseUrl, apiKey, json }) =>
      json<OverseerrMedia>(`${baseUrl}/api/v1/${kind === "series" ? "tv" : "movie"}/${tmdbId}`, {
        service: "overseerr",
        headers: { "X-Api-Key": apiKey },
        timeoutMs: TIMEOUT_MS,
      }),
    ),
  );

/** Request status: 1 waiting, 2 approved, 3 declined, 4 failed, 5 done. Media status: 3 processing, 4 partly, 5 available. */
function requestStatus(status: number | undefined, media: number | undefined): RequestStatus {
  if (status === 1) return "pending";
  if (status === 3) return "declined";
  if (status === 4) return "failed";
  if (status === 5 || media === 5) return "available";
  return media === 3 || media === 4 ? "processing" : "approved";
}

const requestsOf = (media: OverseerrMedia): TitleRequestRecord[] =>
  (media.mediaInfo?.requests ?? []).flatMap((q) =>
    q.requestedBy
      ? [
          {
            userId: q.requestedBy.id,
            name: q.requestedBy.displayName || q.requestedBy.plexUsername,
            status: requestStatus(q.status, media.mediaInfo?.status),
            createdAt: q.createdAt,
            is4k: Boolean(q.is4k),
          },
        ]
      : [],
  );

/** Overseerr's words for a movie, for when Radarr can't say (trailer and cast: extrasOf(), for every title). */
function overseerrFacts(media: OverseerrMedia): Facts {
  const art = (path: string | undefined, extra = "") =>
    path ? `/api/artwork?svc=overseerr&ref=${encodeURIComponent(path)}${extra}` : undefined;
  return {
    title: media.title,
    year: media.releaseDate ? Number(media.releaseDate.slice(0, 4)) : undefined,
    runtime: media.runtime || undefined,
    overview: media.overview || undefined,
    genres: (media.genres ?? []).map((g) => g.name),
    studio: media.productionCompanies?.[0]?.name,
    poster: art(media.posterPath),
    background: art(media.backdropPath, "&kind=backdrop"),
    releaseDates: {},
  };
}

// ── Together ────────────────────────────────────────────────

async function read(kind: TitleKind, id: number): Promise<FullTitle | null> {
  const service = arrOf(kind);
  const keys = titleCacheKeys(kind, id);
  const configs = await getServiceConfigs();
  const on = async (name: string) => configs.some((c) => c.id === name && c.active) && (await getServiceSecret(name)) != null;
  const [arrOn, overseerrOn] = await Promise.all([on(service), on("overseerr")]);
  const failed = new Set<string>();

  const held = arrOn ? await answer(service, share(keys.library, () => readLibrary(kind, id))) : null;
  const libraryKnown = held?.ok === true;
  const found = held?.ok ? held.value : null;
  if (held?.ok === false) failed.add(service);
  if (found?.partly) failed.add(service);

  let record: ArrRecord | null = found?.record ?? null;
  let looked: Answer<ArrRecord | null> | null = null;
  if (arrOn && !record) {
    looked = await answer(service, share(keys.lookup, () => readLookup(kind, id)));
    if (looked.ok) record = looked.value;
    else failed.add(service);
  }

  const tmdbId = kind === "movie" ? id : record?.tmdbId || undefined;
  const recordId = found?.record.id;
  const series = record?.collection;
  const [asked, history, downloads, paged] = await Promise.all([
    overseerrOn && tmdbId ? answer("overseerr", share(keys.request, () => readOverseerr(kind, tmdbId))) : null,
    recordId ? answer(service, share(keys.history, () => readHistory(kind, recordId))) : null,
    found ? answer(service, getDownloads()) : null,
    series?.tmdbId && series.title ? hasCollectionPage(series.tmdbId) : false,
  ]);
  if (asked?.ok === false) failed.add("overseerr");
  if (history?.ok === false) failed.add(service);
  if (downloads && (!downloads.ok || downloads.value.sources.some((s) => s.id === service && !s.ok))) failed.add(service);
  const media = asked?.ok ? asked.value : null;

  let facts: Facts | null = record ? factsOf(kind, record) : null;
  if (!facts && kind === "movie" && media?.title) facts = overseerrFacts(media);
  if (!facts) {
    // Unknown when a service that could tell says so, or when nothing failed to answer.
    const saidNo = looked?.ok === true || (kind === "movie" && asked?.ok === true && !media);
    if (saidNo || failed.size === 0) return null;
    facts = { genres: [], releaseDates: {} };
  }

  const download = downloads?.ok
    ? downloads.value.items.find((i) => i.serviceId === service && (kind === "movie" ? i.tmdbId === id : i.tvdbId === id))
    : undefined;
  const library = found?.library ?? null;
  const collection = paged && series?.tmdbId && series.title ? { tmdbId: series.tmdbId, name: series.title } : undefined;

  return {
    ...facts,
    ...(collection ? { collection } : {}),
    // Only Overseerr has these, also where Radarr or Sonarr supplied the facts above.
    ...(media ? extrasOf(kind, media) : {}),
    kind,
    tmdbId,
    ...(kind === "series" ? { tvdbId: id } : {}),
    serviceId: service,
    library: library && download ? { ...library, state: "downloading" } : library,
    libraryKnown,
    slug: found?.record.titleSlug,
    download,
    requests: media ? requestsOf(media) : [],
    history: history?.ok ? history.value : [],
    plexUrl: media?.mediaInfo?.mediaUrl ?? media?.mediaInfo?.plexUrl,
    jellyfinItemId: media?.mediaInfo?.jellyfinMediaId,
    failed: [...failed],
  };
}

/** Everything about a movie; null when there is no such title. */
export function getMovieTitle(tmdbId: number): Promise<FullTitle | null> {
  return read("movie", tmdbId);
}

/** Everything about a series; null when there is no such title. */
export function getSeriesTitle(tvdbId: number): Promise<FullTitle | null> {
  return read("series", tvdbId);
}
