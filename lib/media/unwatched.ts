// ============================================================
// AERIE — titles nobody has watched for long (server-only)
// What is listed and what may still be removed are decided by the
// same code. When anything can't be told, a title is not suggested
// and not removed. Callers check `library` write.
// ============================================================
import "server-only";
import { neutralArtwork } from "@/lib/data/redact";
import { arrGet } from "@/lib/integrations/clients/arr";
import { bustCache, cached } from "@/lib/integrations/clients/cache";
import { overseerrAllRequests, type RawRequest } from "@/lib/integrations/clients/overseerr-requests";
import { tautulliCommand } from "@/lib/integrations/clients/surprise";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { logText } from "@/lib/logText";
import { externalId, posterOf, readList, readOne, SERVICE_OF, sizeOf, type ArrTitle } from "@/lib/media/arrTitles";
import { keptKey, protectedKeys } from "@/lib/media/keptTitles";
import { markedRows, recordsOf, type LeavingRow } from "@/lib/media/leaving";
import { downloading, on, playing, reportedMatchers, type Configs, type Matcher } from "@/lib/media/largeFiles";
import { libraryKey } from "@/lib/media/libraryCache";
import { LIBRARY_KINDS, type LibraryKind } from "@/lib/media/libraryTypes";
import { allRows, broughtWaits, binSearchWaits, isRunning } from "@/lib/media/replacements/store";
import { askerOf } from "@/lib/media/spaceByPerson";
import {
  UNWATCHED_PAGE_SIZE,
  type KeptOut,
  type MarkedElsewhere,
  type Marking,
  type Unchecked,
  type UnwatchedPage,
  type UnwatchedTitle,
} from "@/lib/media/unwatchedTypes";
import { readWatchHistory, type WatchHistory } from "@/lib/media/watchHistory";
import { notWatchedForAYear, type HistoryState } from "@/lib/media/watchTypes";
import type { AppUser } from "@/lib/types";

const TTL_MS = 60_000;
const FILES_TTL_MS = 10 * 60_000;
const TIMEOUT_MS = 30_000;
const FILE_READS = 5;

interface Options {
  /** Before a removal: nothing from a cache. */
  fresh?: boolean;
  /** Only this title is judged (the history is still matched against the whole list). */
  only?: number;
  now: number;
}

/** Why a title isn't suggested. */
export type Verdict =
  | "gone"
  | "no-files"
  | "running"
  | "unknown"
  | "watched"
  | "new"
  | "files-unread"
  | KeptOut;

export interface Assessment {
  history: HistoryState;
  unchecked: Unchecked[];
  titles: UnwatchedTitle[];
  /** There was no title to judge. */
  empty?: boolean;
  /** Why each judged title that has files is not in `titles`, by its external id. */
  refused: Map<string, Verdict>;
}

/** The later of two dates; null when either of the ones that must be there is missing. */
function latest(dates: (string | undefined)[]): string | null {
  const times = dates.map((d) => Date.parse(d ?? ""));
  return times.length && times.every((t) => !Number.isNaN(t)) ? new Date(Math.max(...times)).toISOString() : null;
}

/** When the newest file of a series arrived; null when that can't be told. */
async function newestFile(recordId: number, fresh?: boolean): Promise<string | null> {
  const key = `${libraryKey("sonarr")}unwatched:files:${recordId}`;
  if (fresh) bustCache(key);
  return cached(key, FILES_TTL_MS, async () => {
    const files = await arrGet<{ dateAdded?: string }[]>("sonarr", `/api/v3/episodefile?seriesId=${recordId}`, TIMEOUT_MS);
    if (!Array.isArray(files)) throw new Error("no file list");
    return latest(files.map((f) => f.dateAdded));
  });
}

// ── What keeps a title ──────────────────────────────────────

/** Waiting, or approved and not all here yet. Declined, failed and completed ones are closed. */
function isOpen(r: RawRequest): boolean {
  if (r.status === 1) return true;
  return r.status === 2 && (r.is4k ? r.media?.status4k : r.media?.status) !== 5;
}

export const forTitle = (kind: LibraryKind, r: RawRequest, t: ArrTitle) =>
  kind === "movie"
    ? r.type === "movie" && Boolean(t.tmdbId) && r.media?.tmdbId === t.tmdbId
    : r.type === "tv" && ((Boolean(t.tvdbId) && r.media?.tvdbId === t.tvdbId) || (Boolean(t.tmdbId) && r.media?.tmdbId === t.tmdbId));

/** Every request. Throws when they can't all be read; none without a request system. */
export async function readRequests(configs: Configs, fresh?: boolean): Promise<RawRequest[]> {
  if (!(await on(configs, "overseerr"))) return [];
  if (fresh) bustCache("overseerr:requests:all");
  const { requests, complete } = await cached("overseerr:requests:all", TTL_MS, overseerrAllRequests);
  if (!complete) throw new Error("too many requests to read");
  return requests;
}

/** Throws when a media server doesn't give a proper answer. */
async function readPlaying(kind: LibraryKind, configs: Configs): Promise<Matcher> {
  if (await on(configs, "tautulli")) {
    const activity = await tautulliCommand<{ sessions?: unknown }>("get_activity");
    if (!Array.isArray(activity.sessions)) throw new Error("no sessions in the activity");
  }
  const { match, failed } = await playing(kind, configs);
  if (failed) throw new Error("a media server didn't answer");
  return match;
}

/** Titles with a replacement that is under way or still has something to do. */
async function readReplacing(): Promise<Set<string>> {
  const rows = await allRows();
  const busy = rows.filter(
    (r) => isRunning(r) || r.state === "attention" || (r.state === "failed" && r.keep) || broughtWaits(r) || binSearchWaits(r),
  );
  return new Set(busy.map((r) => keptKey(r.kind, r.externalId)));
}

/** A failed read is noted and answers with `null`. */
async function attempt<T>(what: Unchecked, unchecked: Set<Unchecked>, read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (e) {
    console.warn(`[unwatched] ${what}: ${logText(e)}`);
    unchecked.add(what);
    return null;
  }
}

// ── Judging ─────────────────────────────────────────────────

/** The reads that take long, done once for the titles of a removal batch. */
export interface Shared {
  configs: Configs;
  lists: Map<LibraryKind, ArrTitle[]>;
  history: WatchHistory;
  /** There was no title at all. */
  empty: boolean;
  /** Null when they couldn't be read, or weren't needed. */
  requests: RawRequest[] | null;
  issues: Map<LibraryKind, Matcher> | null;
  unchecked: Set<Unchecked>;
}

const LIST_OF: Record<LibraryKind, Unchecked> = { movie: "movies", series: "series" };

export async function readShared(kinds: readonly LibraryKind[], { fresh, now }: Options): Promise<Shared> {
  const unchecked = new Set<Unchecked>();
  const configs = await getServiceConfigs();

  const lists = new Map<LibraryKind, ArrTitle[]>();
  await Promise.all(
    kinds.map(async (kind) => {
      if (!(await on(configs, SERVICE_OF[kind]))) return;
      const list = await attempt(LIST_OF[kind], unchecked, () => readList(kind, fresh));
      if (list) lists.set(kind, list);
    }),
  );

  const library = [...lists].flatMap(([kind, list]) => list.map((r) => ({ kind, title: r.title ?? "", year: r.year })));
  // With nothing to match, Tautulli isn't asked.
  const history: WatchHistory = library.length
    ? await readWatchHistory(library, { fresh, now })
    : { state: { known: true, since: new Date(now).toISOString() }, lastPlayed: () => ({ known: false }) };
  const shared = { configs, lists, history, empty: !library.length, requests: null, issues: null, unchecked };
  if (shared.empty || !history.state.known) return shared;

  const [requests, issues] = await Promise.all([
    attempt("requests", unchecked, () => readRequests(configs, fresh)),
    attempt("reports", unchecked, () => reportedMatchers(kinds, configs)),
  ]);
  return { ...shared, requests, issues };
}

type Judged = Assessment & { requests: RawRequest[] };

/** `requests` for who asked first; empty without them. */
export async function assess(kinds: readonly LibraryKind[], options: Options): Promise<Judged> {
  const shared = await readShared(kinds, options);
  return judgeAll(shared, shared.lists, new Set(shared.unchecked), options);
}

/**
 * One title of a batch, right before something is done with it: its record, what plays and downloads,
 * protections and replacements are read now; history, requests and reports are the batch's.
 */
export async function assessAgain(shared: Shared, kind: LibraryKind, id: number, now: number): Promise<Judged> {
  const unchecked = new Set(shared.unchecked);
  unchecked.delete(LIST_OF[kind === "movie" ? "series" : "movie"]);
  const lists = new Map<LibraryKind, ArrTitle[]>();
  if (shared.lists.has(kind)) {
    const read = await attempt(LIST_OF[kind], unchecked, () => readOne(kind, id));
    if (read) lists.set(kind, read);
  }
  return judgeAll(shared, lists, unchecked, { fresh: true, only: id, now });
}

async function judgeAll(shared: Shared, lists: Map<LibraryKind, ArrTitle[]>, unchecked: Set<Unchecked>, options: Options): Promise<Judged> {
  const { fresh, only, now } = options;
  const { configs, history, requests, issues } = shared;
  const refused = new Map<string, Verdict>();
  const nothing = { history: history.state, titles: [], refused, requests: [] };
  if (shared.empty) return { ...nothing, empty: true, unchecked: [...unchecked] };
  if (!history.state.known) return { ...nothing, unchecked: [...unchecked] };

  const [kept, replacing] = await Promise.all([
    attempt("protected", unchecked, () => protectedKeys(now)),
    attempt("replacements", unchecked, readReplacing),
  ]);
  const busy = new Map<LibraryKind, { playing: Matcher; downloading: Matcher }>();
  await Promise.all(
    [...lists.keys()].map(async (kind) => {
      const [plays, queue] = await Promise.all([
        attempt("playing", unchecked, () => readPlaying(kind, configs)),
        // The queue is one service's, so only its kind depends on it.
        attempt(LIST_OF[kind], unchecked, async () => (await downloading(kind)).match),
      ]);
      if (plays && queue) busy.set(kind, { playing: plays, downloading: queue });
    }),
  );
  if (!requests || !issues || !kept || !replacing || unchecked.has("playing")) return { ...nothing, unchecked: [...unchecked] };

  const open = requests.filter(isOpen);
  const titles: UnwatchedTitle[] = [];

  async function judge(kind: LibraryKind, r: ArrTitle, id: number): Promise<UnwatchedTitle | Verdict> {
    if (sizeOf(kind, r) <= 0 || !r.id) return "no-files";
    if (kind === "series" && r.status !== "ended") return "running";
    const last = history.lastPlayed({ kind, title: r.title ?? "", year: r.year });
    if (!last.known) return "unknown";
    // A movie can sit in Radarr long before its file arrives; a series' files are read below.
    let added = kind === "movie" ? latest([r.added, r.movieFile?.dateAdded]) : latest([r.added]);
    if (!added) return "unknown";
    const quiet = (at: string) => notWatchedForAYear(last, at, history.state, now);
    if (!quiet(added)) {
      // Which of the two it is, as far as the last play tells.
      const EPOCH = new Date(0).toISOString();
      return last.at && !notWatchedForAYear(last, EPOCH, { known: true, since: EPOCH }, now) ? "watched" : "new";
    }

    const busyWith = busy.get(kind)!;
    const candidate = { tmdbId: r.tmdbId, tvdbId: r.tvdbId, title: r.title ?? "", year: r.year };
    if (busyWith.playing(candidate)) return "playing";
    if (busyWith.downloading(candidate)) return "downloading";
    if (open.some((q) => forTitle(kind, q, r))) return "requested";
    if (issues!.get(kind)!(candidate)) return "reported";
    if (kept!.has(keptKey(kind, id))) return "protected";
    if (replacing!.has(keptKey(kind, id))) return "replacing";

    if (kind === "series") {
      const newest = await newestFile(r.id, fresh).catch((e: unknown) => {
        console.warn(`[unwatched] files of a series: ${logText(e)}`);
        return null;
      });
      if (!newest) return "files-unread";
      added = latest([added, newest])!;
      if (!quiet(added)) return "new";
    }
    return {
      kind,
      externalId: id,
      tmdbId: r.tmdbId,
      title: r.title ?? "Untitled",
      year: r.year || undefined,
      poster: posterOf(kind, r),
      sizeBytes: sizeOf(kind, r),
      lastPlayed: last.at,
      added,
    };
  }

  const judged: { kind: LibraryKind; r: ArrTitle; id: number }[] = [];
  for (const [kind, list] of lists) {
    if (!busy.has(kind)) continue;
    for (const r of list) {
      const id = externalId(kind, r);
      if (id && (only === undefined || id === only)) judged.push({ kind, r, id });
    }
  }
  for (let i = 0; i < judged.length; i += FILE_READS) {
    await Promise.all(
      judged.slice(i, i + FILE_READS).map(async ({ kind, r, id }) => {
        const verdict = await judge(kind, r, id);
        if (typeof verdict === "string") refused.set(keptKey(kind, id), verdict);
        else titles.push(verdict);
      }),
    );
  }
  if ([...refused.values()].includes("files-unread")) unchecked.add("seriesFiles");
  titles.sort((a, b) => b.sizeBytes - a.sizeBytes || a.title.localeCompare(b.title) || a.externalId - b.externalId);
  return { history: history.state, unchecked: [...unchecked], titles, refused, requests };
}

// ── One page ────────────────────────────────────────────────

/** The first to ask for a title, of the requests that led to something. */
function askedBy(title: UnwatchedTitle, requests: RawRequest[]): string | undefined {
  const own = requests
    .filter((r) => (r.status === 2 || r.status === 5) && forTitle(title.kind, r, { tmdbId: title.tmdbId, tvdbId: title.externalId }))
    .sort((a, b) => (Date.parse(a.createdAt ?? "") || 0) - (Date.parse(b.createdAt ?? "") || 0) || a.id - b.id)[0];
  return own && askerOf(own.requestedBy).name;
}

/** Marked titles that aren't suggested, so that they can still be taken off. */
async function elsewhere(rows: LeavingRow[], markings: Map<string, Marking>, suggested: Set<string>): Promise<MarkedElsewhere[]> {
  const others = rows.filter((r) => !suggested.has(keptKey(r.kind, r.externalId)));
  const { found, unread } = await recordsOf(others);
  return others
    .flatMap((r) => {
      const record = found.get(keptKey(r.kind, r.externalId));
      // Gone from the library; a list that can't be read says nothing about that.
      if (!record && !unread.has(r.kind)) return [];
      return [{ kind: r.kind, externalId: r.externalId, tmdbId: record?.tmdbId, title: record?.title ?? r.title, ...markings.get(keptKey(r.kind, r.externalId))! }];
    })
    .sort((a, b) => a.until.localeCompare(b.until) || a.title.localeCompare(b.title));
}

export async function getUnwatched(
  user: Pick<AppUser, "role">,
  page: number,
  withAsker: boolean,
  now: number = Date.now(),
): Promise<UnwatchedPage> {
  const { history, unchecked, titles, refused, requests, empty } = await assess(LIBRARY_KINDS, { now });
  const leftOut: Record<KeptOut, number> = { playing: 0, downloading: 0, requested: 0, reported: 0, protected: 0, replacing: 0 };
  let unknown = 0;
  for (const verdict of refused.values()) {
    if (verdict === "unknown") unknown++;
    else if (verdict in leftOut) leftOut[verdict as KeptOut]++;
  }
  const rows = await markedRows();
  const markings = new Map(rows.map((r) => [keptKey(r.kind, r.externalId), { until: r.until.toISOString(), expired: r.until.getTime() <= now }]));
  const marked = await elsewhere(rows, markings, new Set(titles.map((t) => keptKey(t.kind, t.externalId))));
  const items = titles
    .slice((page - 1) * UNWATCHED_PAGE_SIZE, page * UNWATCHED_PAGE_SIZE)
    .map((t) => {
      const leaving = markings.get(keptKey(t.kind, t.externalId));
      return { ...t, ...(withAsker ? { askedBy: askedBy(t, requests) } : {}), ...(leaving ? { leaving } : {}) };
    });
  const result: UnwatchedPage = {
    items,
    total: titles.length,
    totalBytes: titles.reduce((n, t) => n + t.sizeBytes, 0),
    page,
    pageSize: UNWATCHED_PAGE_SIZE,
    history,
    leftOut,
    unknown,
    unchecked,
    ...(marked.length ? { marked } : {}),
    ...(empty ? { empty } : {}),
  };
  // Covers are addressed by their service's id, which not everyone may see.
  return user.role === "admin" ? result : neutralArtwork(result);
}
