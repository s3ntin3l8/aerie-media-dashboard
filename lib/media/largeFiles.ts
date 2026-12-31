// ============================================================
// AERIE — the files that take the most room (server-only)
// Radarr's and Sonarr's own lists, without a search. Titles that are
// being watched, downloaded or reported as broken are left out.
// Callers check `library` write.
// ============================================================
import "server-only";
import { neutralArtwork } from "@/lib/data/redact";
import { arrGet, arrPoster } from "@/lib/integrations/clients/arr";
import { cached } from "@/lib/integrations/clients/cache";
import { jellyfinNowPlaying } from "@/lib/integrations/clients/jellyfin";
import { overseerrIssueList } from "@/lib/integrations/clients/overseerr-issues";
import { tautulliActivity } from "@/lib/integrations/clients/tautulli";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { logText } from "@/lib/logText";
import { arrQueueAll } from "@/lib/integrations/clients/arrQueueFull";
import { toItems } from "@/lib/media/downloads";
import { currentFacts, type MediaFile } from "@/lib/media/fileFacts";
import {
  DEFAULT_MIN_GB,
  LARGE_MAX_PAGE_SIZE,
  LARGE_PAGE_SIZE,
  type LargeFile,
  type LargeItem,
  type LargePage,
  type LargeQuery,
  type LargeSeason,
  type LeftOut,
} from "@/lib/media/largeTypes";
import { libraryKey } from "@/lib/media/libraryCache";
import { LIBRARY_KINDS, type LibraryKind } from "@/lib/media/libraryTypes";
import { plain } from "@/lib/searchView";
import type { AppUser, NowPlaying } from "@/lib/types";

const GiB = 1024 ** 3;
const TTL_MS = 60_000;
const TIMEOUT_MS = 30_000;
const FILE_READS = 5;

/** The query of GET /api/library/large, or null for any value it doesn't know. */
export function parseLargeQuery(params: URLSearchParams): LargeQuery | null {
  const kind = params.get("kind") as LibraryKind | null;
  if (!kind || !LIBRARY_KINDS.includes(kind)) return null;
  const minGb = params.get("minGb") ?? String(DEFAULT_MIN_GB[kind]);
  const page = params.get("page") ?? "1";
  const pageSize = params.get("pageSize") ?? String(LARGE_PAGE_SIZE);
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(minGb) || Number(minGb) <= 0 || !/^[1-9]\d{0,5}$/.test(page) || !/^[1-9]\d?$/.test(pageSize)) return null;
  if (Number(pageSize) > LARGE_MAX_PAGE_SIZE) return null;
  return { kind, minGb: Number(minGb), page: Number(page), pageSize: Number(pageSize) };
}

// ── The library ─────────────────────────────────────────────

interface ArrFile extends MediaFile {
  seasonNumber?: number;
  customFormatScore?: number;
  quality?: { quality?: { name?: string } };
}

interface ArrTitle {
  id?: number;
  tmdbId?: number;
  tvdbId?: number;
  title?: string;
  year?: number;
  images?: { coverType: string; remoteUrl?: string; url?: string }[];
  sizeOnDisk?: number;
  movieFile?: ArrFile;
  statistics?: { episodeFileCount?: number; sizeOnDisk?: number };
}

/** What a title is told apart by when something is busy with it. */
export type BusyCandidate = Pick<Candidate, "tmdbId" | "tvdbId" | "title" | "year">;

interface Candidate {
  recordId: number;
  tmdbId?: number;
  tvdbId?: number;
  title: string;
  year?: number;
  poster?: string;
  sizeBytes: number;
  /** What the size limit is compared with. */
  perFile: number;
  movieFile?: ArrFile;
}

const SERVICE_OF = { movie: "radarr", series: "sonarr" } as const;

async function readTitles(kind: LibraryKind): Promise<Candidate[]> {
  const service = SERVICE_OF[kind];
  const list = await arrGet<ArrTitle[]>(service, kind === "movie" ? "/api/v3/movie" : "/api/v3/series", TIMEOUT_MS);
  return list.flatMap((r) => {
    if (!r.id || !(kind === "movie" ? r.tmdbId && r.movieFile : r.tvdbId)) return [];
    const files = kind === "movie" ? 1 : (r.statistics?.episodeFileCount ?? 0);
    const sizeBytes = (kind === "movie" ? (r.movieFile?.size ?? r.sizeOnDisk) : r.statistics?.sizeOnDisk) ?? 0;
    if (files === 0 || sizeBytes === 0) return [];
    const art = arrPoster(service, { images: (r.images ?? []).filter((i) => i.coverType === "poster") });
    return [
      {
        recordId: r.id,
        tmdbId: r.tmdbId,
        tvdbId: r.tvdbId,
        title: r.title ?? "Untitled",
        year: r.year || undefined,
        poster: art?.startsWith("/api/artwork?") ? `${art}&size=small` : undefined,
        sizeBytes,
        perFile: sizeBytes / files,
        movieFile: r.movieFile,
      },
    ];
  });
}

const fileOfRecord = (files: ArrFile[]): LargeFile => {
  const quality = files[0]?.quality?.quality?.name;
  return {
    facts: currentFacts(files),
    ...(files.every((f) => f.quality?.quality?.name === quality) ? { quality } : {}),
    ...(files.every((f) => f.customFormatScore === files[0]?.customFormatScore) ? { score: files[0]?.customFormatScore } : {}),
  };
};

async function seasonsOf(seriesId: number): Promise<LargeSeason[]> {
  const files = await arrGet<ArrFile[]>("sonarr", `/api/v3/episodefile?seriesId=${seriesId}`, TIMEOUT_MS);
  const numbers = [...new Set(files.map((f) => f.seasonNumber ?? 0))].sort((a, b) => a - b);
  return numbers.map((season) => {
    const own = files.filter((f) => (f.seasonNumber ?? 0) === season);
    return { season, fileCount: own.length, ...fileOfRecord(own) };
  });
}

async function itemOf(kind: LibraryKind, c: Candidate): Promise<LargeItem> {
  const base = { title: c.title, year: c.year, poster: c.poster, sizeBytes: c.sizeBytes };
  if (kind === "movie") return { ...base, kind, tmdbId: c.tmdbId!, file: fileOfRecord([c.movieFile!]) };
  const seasons = await seasonsOf(c.recordId).catch((e: unknown) => {
    console.warn(`[large] files of a series: ${logText(e)}`);
    return null;
  });
  return { ...base, kind, tvdbId: c.tvdbId!, averageBytes: c.perFile, seasons: seasons ?? [], filesRead: seasons !== null };
}

// ── What is left out ────────────────────────────────────────

/** Whether a candidate is one of these. */
export type Matcher = (c: BusyCandidate) => boolean;

export type Configs = Awaited<ReturnType<typeof getServiceConfigs>>;

/** Set up and switched on. `configs` is read once per request. */
export async function on(configs: Configs, id: string): Promise<boolean> {
  return configs.some((c) => c.id === id && c.active) && (await getServiceSecret(id)) != null;
}

const name = (title: string) => plain(title.replace(/\s*\(\d{4}\)\s*$/, ""));

const byIds = (kind: LibraryKind, tmdb: Set<number | undefined>, tvdb: Set<number | undefined>): Matcher => (c) =>
  (c.tmdbId ? tmdb.has(c.tmdbId) : false) || (kind === "series" && tvdb.has(c.tvdbId));

/**
 * A stream of a series often carries no id of the show, so the name counts too: leaving out one
 * title too many does no harm. `failed` when one of the media servers didn't answer.
 */
export async function playing(kind: LibraryKind, configs: Configs): Promise<{ match: Matcher; failed: boolean }> {
  const [tautulli, jellyfin] = await Promise.all([on(configs, "tautulli"), on(configs, "jellyfin")]);
  const reads = await Promise.allSettled([
    tautulli ? tautulliActivity().then((a) => a.sessions) : Promise.resolve<NowPlaying[]>([]),
    jellyfin ? jellyfinNowPlaying() : Promise.resolve<NowPlaying[]>([]),
  ]);
  const sessions = reads.flatMap((r) => (r.status === "fulfilled" ? r.value : [])).filter((s) => s.kind === kind);
  for (const r of reads) if (r.status === "rejected") console.warn(`[large] playing: ${logText(r.reason)}`);
  const ids = byIds(kind, new Set(sessions.map((s) => s.tmdbId)), new Set(sessions.map((s) => s.tvdbId)));
  const match: Matcher = (c) =>
    ids(c) ||
    sessions.some((s) => name(s.title) === name(c.title) && (kind === "series" || !s.tmdbId) && (kind === "series" || !s.year || s.year === c.year));
  return { match, failed: reads.some((r) => r.status === "rejected") };
}

/** The queue alone: nothing else of the downloads is needed here. */
export async function downloading(kind: LibraryKind) {
  const service = SERVICE_OF[kind];
  const own = toItems(service, await arrQueueAll(service));
  return { match: byIds(kind, new Set(own.map((i) => i.tmdbId)), new Set(own.map((i) => i.tvdbId))), failed: false };
}

/** The open reports, read once for all the kinds asked about. */
export async function reportedMatchers(kinds: readonly LibraryKind[], configs: Configs): Promise<Map<LibraryKind, Matcher>> {
  const issues = (await on(configs, "overseerr")) ? await overseerrIssueList({ filter: "open" }) : [];
  return new Map(
    kinds.map((kind) => {
      const own = issues.filter((i) => i.kind === kind);
      return [kind, byIds(kind, new Set(own.map((i) => i.tmdbId)), new Set(own.map((i) => i.tvdbId)))];
    }),
  );
}

export async function reported(kind: LibraryKind, configs: Configs): Promise<{ match: Matcher; failed: boolean }> {
  return { match: (await reportedMatchers([kind], configs)).get(kind)!, failed: false };
}

/** In this order: a title counts for the first that has it. */
const CHECKS: [LeftOut, (kind: LibraryKind, configs: Configs) => Promise<{ match: Matcher; failed: boolean }>][] = [
  ["playing", playing],
  ["downloading", downloading],
  ["reported", reported],
];

/** A check that got only part of its answer. */
class PartlyFailed extends Error {
  constructor(readonly match: Matcher) {
    super("a media server didn't answer");
  }
}

/** A check, kept as long as the title list. Only a whole answer is kept: a failure is asked again. */
function keptCheck(what: LeftOut, read: (typeof CHECKS)[number][1], kind: LibraryKind, configs: Configs) {
  const key = `${libraryKey(SERVICE_OF[kind])}large:${what}`;
  return cached(
    key,
    TTL_MS,
    async () => {
      const found = await read(kind, configs);
      if (found.failed) throw new PartlyFailed(found.match);
      return found;
    },
    { stale: false },
  );
}

// ── One page ────────────────────────────────────────────────

export async function getLargeFiles(query: LargeQuery, user: Pick<AppUser, "role">): Promise<LargePage> {
  const { kind, minGb, page, pageSize } = query;
  const empty: LargePage = {
    kind,
    minGb,
    page,
    pageSize,
    items: [],
    total: 0,
    leftOut: { playing: 0, downloading: 0, reported: 0 },
    unread: [],
    configured: true,
    ok: true,
  };
  const configs = await getServiceConfigs();
  if (!(await on(configs, SERVICE_OF[kind]))) return { ...empty, configured: false };

  let titles: Candidate[];
  try {
    titles = await cached(`${libraryKey(SERVICE_OF[kind])}large`, TTL_MS, () => readTitles(kind));
  } catch (e) {
    console.warn(`[large] ${logText(e)}`);
    return { ...empty, ok: false };
  }

  const checks = await Promise.all(
    CHECKS.map(async ([what, read]) => {
      try {
        return { what, ...(await keptCheck(what, read, kind, configs)) };
      } catch (e) {
        if (e instanceof PartlyFailed) return { what, match: e.match, failed: true };
        console.warn(`[large] ${what}: ${logText(e)}`);
        return { what, match: () => false, failed: true };
      }
    }),
  );

  const leftOut = { ...empty.leftOut };
  const listed = titles
    .filter((c) => c.perFile > minGb * GiB)
    .filter((c) => {
      const busy = checks.find((check) => check.match(c));
      if (busy) leftOut[busy.what]++;
      return !busy;
    })
    .sort((a, b) => b.sizeBytes - a.sizeBytes || a.title.localeCompare(b.title) || a.recordId - b.recordId);

  const shown = listed.slice((page - 1) * pageSize, page * pageSize);
  const items: LargeItem[] = [];
  for (let i = 0; i < shown.length; i += FILE_READS) {
    items.push(...(await Promise.all(shown.slice(i, i + FILE_READS).map((c) => itemOf(kind, c)))));
  }

  const result: LargePage = { ...empty, items, total: listed.length, leftOut, unread: checks.filter((c) => c.failed).map((c) => c.what) };
  // Covers are addressed by their service's id, which not everyone may see.
  return user.role === "admin" ? result : neutralArtwork(result);
}
