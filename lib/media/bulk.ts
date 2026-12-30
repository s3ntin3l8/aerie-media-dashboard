// ============================================================
// AERIE — change several titles at once (server-only)
// The browser sends TMDB ids and TVDB ids in two lists. Each
// service turns only its own list into record ids, from a list
// read just now. Callers check `library` write first.
// ============================================================
import "server-only";
import { runOperation, safeErrorText } from "@/lib/admin/operations";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { hiddenServices } from "@/lib/data/redact";
import { arrGet, arrSend } from "@/lib/integrations/clients/arr";
import { IntegrationError } from "@/lib/integrations/http";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { logText } from "@/lib/logText";
import { MAX_BULK, SEARCH_CONFIRM_ABOVE, type BulkChange, type BulkRequest, type BulkResult } from "@/lib/media/bulkTypes";
import { bustMonitoring, withSeriesLock, type ArrId } from "@/lib/media/monitoring";
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import type { AppUser } from "@/lib/types";

/** The whole list and a change of many titles are both slow. */
const LIST_TIMEOUT_MS = 30_000;
const WRITE_TIMEOUT_MS = 60_000;
const PROFILE_TIMEOUT_MS = 8_000;
const SEARCHES_AT_ONCE = 3;
/** After this many failed searches in a row the rest aren't sent. */
const GIVE_UP_AFTER = 5;

const positive = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

const idList = (v: unknown): number[] | null =>
  Array.isArray(v) && v.length <= MAX_BULK && v.every(positive) && new Set(v).size === v.length ? [...(v as number[])] : null;

function parseChange(v: unknown): BulkChange | null {
  if (!v || typeof v !== "object") return null;
  const c = v as Record<string, unknown>;
  if (c.action === "monitor" || c.action === "unmonitor") return { action: c.action };
  if (c.action === "profile") return positive(c.profileId) ? { action: "profile", profileId: c.profileId } : null;
  if (c.action === "search") return { action: "search", confirmed: c.confirmed === true };
  return null;
}

/** A copy with only the fields of a request, or why it can't be one. */
function parseBulk(value: unknown): BulkRequest | string {
  const INVALID = "That can't be changed.";
  if (!value || typeof value !== "object") return INVALID;
  const r = value as Record<string, unknown>;
  const movies = idList(r.movies);
  const series = idList(r.series);
  const change = parseChange(r.change);
  if (!movies || !series || !change) return INVALID;
  const total = movies.length + series.length;
  if (total === 0) return INVALID;
  if (total > MAX_BULK) return `At most ${MAX_BULK} titles can be changed at once.`;
  if (change.action === "profile" && movies.length && series.length) {
    return "Change the quality profile of movies or series, not both at once.";
  }
  return { movies, series, change };
}

interface Listed {
  id?: number;
  tmdbId?: number;
  tvdbId?: number;
  title?: string;
}
interface Found {
  publicId: number;
  id: number;
  title: string;
}

/** What differs between Radarr and Sonarr. A side only ever sees its own list of ids. */
interface Side {
  service: ArrId;
  listPath: string;
  publicId: (r: Listed) => number | undefined;
  editor: (ids: number[], fields: Record<string, unknown>) => [string, Record<string, unknown>];
  target: (publicId: number) => MonitorTarget;
  one: string;
  many: string;
}

const MOVIES: Side = {
  service: "radarr",
  listPath: "/api/v3/movie",
  publicId: (r) => r.tmdbId,
  editor: (movieIds, fields) => ["/api/v3/movie/editor", { movieIds, ...fields }],
  target: (tmdbId) => ({ kind: "movie", tmdbId }),
  one: "movie",
  many: "movies",
};

const SERIES: Side = {
  service: "sonarr",
  listPath: "/api/v3/series",
  publicId: (r) => r.tvdbId,
  editor: (seriesIds, fields) => ["/api/v3/series/editor", { seriesIds, ...fields }],
  target: (tvdbId) => ({ kind: "series", tvdbId }),
  one: "series",
  many: "series",
};

const count = (side: Side, n: number) => `${n} ${n === 1 ? side.one : side.many}`;
const were = (n: number) => (n === 1 ? "is" : "are");

/** The names the log gets: the first few. */
function named(side: Side, found: Found[]): string {
  const names = found.slice(0, 5).map((f) => f.title);
  const more = found.length - names.length;
  return `${count(side, found.length)}: ${names.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
}

/** No answer, or a proxy that gave up waiting: the service may have done it anyway. */
const unclear = (e: unknown) => e instanceof IntegrationError && (e.status === undefined || e.status === 502 || e.status === 504);

interface Outcome {
  lines: string[];
  undone: number[];
}

interface Context {
  /** The service's name, or plain words for someone who may not see it. */
  name: string;
  admin: boolean;
}

/** The upstream's reason, for an admin only. */
function reason(context: Context, e: unknown): string {
  const text = safeErrorText(e instanceof IntegrationError && e.detail ? e.detail : e);
  console.warn(`[library] bulk: ${logText(safeErrorText(e))}`);
  return context.admin ? ` ${text}` : "";
}

async function fresh(side: Side, wanted: number[]): Promise<{ found: Found[]; gone: number[] }> {
  if ((await getServiceSecret(side.service)) == null) throw new Error(`${side.service} is not set up`);
  const list = await arrGet<Listed[]>(side.service, side.listPath, LIST_TIMEOUT_MS);
  const records = new Map<number, Found>();
  for (const r of list) {
    const publicId = side.publicId(r);
    if (publicId && positive(r.id)) records.set(publicId, { publicId, id: r.id, title: r.title ?? side.one });
  }
  return {
    found: wanted.flatMap((id) => records.get(id) ?? []),
    gone: wanted.filter((id) => !records.has(id)),
  };
}

/** A season change sends the whole series back, so it waits, and is waited for. In one order. */
function locked<T>(side: Side, ids: number[], run: () => Promise<T>): Promise<T> {
  if (side !== SERIES) return run();
  return [...ids].sort((a, b) => b - a).reduce((next, id) => () => withSeriesLock(id, next), run)();
}

const DOING = { monitor: "Start monitoring", unmonitor: "Stop monitoring", profile: "Change quality profile", search: "Search" };

async function edit(side: Side, context: Context, change: Exclude<BulkChange, { action: "search" }>, found: Found[]): Promise<Outcome> {
  const ids = found.map((f) => f.id);
  const [path, body] = side.editor(
    ids,
    change.action === "profile" ? { qualityProfileId: change.profileId } : { monitored: change.action === "monitor" },
  );
  try {
    await locked(side, ids, () =>
      runOperation({ action: DOING[change.action], serviceId: side.service, target: named(side, found), section: "library" }, () =>
        arrSend(side.service, "PUT", path, body, WRITE_TIMEOUT_MS),
      ),
    );
    return { lines: [`${count(side, found.length)} changed.`], undone: [] };
  } catch (e) {
    const why = reason(context, e);
    const line = unclear(e)
      ? `${context.name} didn't answer, so it's unknown whether ${count(side, found.length)} changed.`
      : `${context.name} refused the change, so ${count(side, found.length)} ${were(found.length)} unchanged.`;
    return { lines: [line + why], undone: found.map((f) => f.publicId) };
  }
}

const command = (body: Record<string, unknown>) => arrSend("radarr", "POST", "/api/v3/command", body);

async function searchMovies(context: Context, found: Found[]): Promise<Outcome> {
  try {
    await runOperation({ action: DOING.search, serviceId: MOVIES.service, target: named(MOVIES, found), section: "library" }, () =>
      command({ name: "MoviesSearch", movieIds: found.map((f) => f.id) }),
    );
    return { lines: [`Searching for ${count(MOVIES, found.length)}.`], undone: [] };
  } catch (e) {
    const why = reason(context, e);
    const line = unclear(e)
      ? `${context.name} didn't answer, so it's unknown whether ${count(MOVIES, found.length)} are being searched.`
      : `${context.name} couldn't search, so ${count(MOVIES, found.length)} weren't searched.`;
    return { lines: [line + why], undone: found.map((f) => f.publicId) };
  }
}

/** One command for each series, a few at a time, and one entry in the log. */
async function searchSeries(context: Context, found: Found[]): Promise<Outcome> {
  const queue = [...found];
  const sent = new Set<number>();
  let failure: unknown;
  let inARow = 0;
  const next = async () => {
    for (let f = queue.shift(); f && inARow < GIVE_UP_AFTER; f = queue.shift()) {
      try {
        await arrSend("sonarr", "POST", "/api/v3/command", { name: "SeriesSearch", seriesId: f.id });
        sent.add(f.publicId);
        inARow = 0;
      } catch (e) {
        failure = e;
        inARow++;
      }
    }
  };
  let why = "";
  try {
    await runOperation({ action: DOING.search, serviceId: SERIES.service, target: named(SERIES, found), section: "library" }, async () => {
      await Promise.all(Array.from({ length: SEARCHES_AT_ONCE }, next));
      if (sent.size < found.length) {
        const text = safeErrorText(failure instanceof IntegrationError && failure.detail ? failure.detail : failure);
        const missed = found.filter((f) => !sent.has(f.publicId)).map((f) => f.title);
        throw new Error(`${missed.length} of ${found.length} searches failed (${missed.slice(0, 5).join(", ")}): ${text}`);
      }
    });
  } catch (e) {
    why = reason(context, failure ?? e);
  }
  const undone = found.filter((f) => !sent.has(f.publicId)).map((f) => f.publicId);
  const lines = sent.size ? [`Searching for ${count(SERIES, sent.size)}.`] : [];
  if (undone.length) lines.push(`${context.name} couldn't search ${count(SERIES, undone.length)}.${why}`);
  return { lines, undone };
}

async function onSide(side: Side, context: Context, change: BulkChange, wanted: number[]): Promise<Outcome> {
  let read: Awaited<ReturnType<typeof fresh>>;
  try {
    read = await fresh(side, wanted);
  } catch (e) {
    const left = change.action === "search" ? "weren't searched" : `${were(wanted.length)} unchanged`;
    return { lines: [`${context.name} didn't respond, so ${count(side, wanted.length)} ${left}.${reason(context, e)}`], undone: wanted };
  }
  const { found, gone } = read;
  let outcome: Outcome = { lines: [], undone: [] };
  if (found.length) {
    try {
      outcome =
        change.action !== "search"
          ? await edit(side, context, change, found)
          : await (side === MOVIES ? searchMovies : searchSeries)(context, found);
    } finally {
      // Also after a failure: a timed-out write may still have happened.
      for (const f of found) bustMonitoring(side.target(f.publicId), f.id);
    }
  }
  if (gone.length) outcome.lines.push(`${count(side, gone.length)} ${were(gone.length)} no longer in the library.`);
  return { lines: outcome.lines, undone: [...outcome.undone, ...gone] };
}

/** "Missing": the profile isn't one of this service's. A service that doesn't answer is found out later. */
async function profileMissing(side: Side, profileId: number): Promise<boolean> {
  try {
    const profiles = await arrGet<{ id: number }[]>(side.service, "/api/v3/qualityprofile", PROFILE_TIMEOUT_MS);
    return !profiles.some((p) => p.id === profileId);
  } catch {
    return false;
  }
}

export async function bulkChange(user: AppUser, value: unknown): Promise<BulkResult> {
  const request = parseBulk(value);
  if (typeof request === "string") return { ok: false, message: request };
  const { movies, series, change } = request;
  if (change.action === "search" && !change.confirmed && movies.length + series.length > SEARCH_CONFIRM_ABOVE) {
    return { ok: false, confirm: true, message: `Search for ${movies.length + series.length} titles?` };
  }

  const configs = await getServiceConfigs();
  const hidden = hiddenServices(configs, await getServiceAccess(user));
  const context = (side: Side): Context => {
    const config = configs.find((c) => c.id === side.service);
    const plain = side === MOVIES ? "The movie service" : "The series service";
    return { name: config && !hidden.has(side.service) ? config.name : plain, admin: user.role === "admin" };
  };
  const active = (side: Side) => configs.some((c) => c.id === side.service && c.active);

  if (change.action === "profile") {
    const side = movies.length ? MOVIES : SERIES;
    if (active(side) && (await getServiceSecret(side.service)) != null && (await profileMissing(side, change.profileId))) {
      return { ok: false, message: "That quality profile isn't there any more." };
    }
  }

  const run = async (side: Side, wanted: number[]): Promise<Outcome> => {
    if (!wanted.length) return { lines: [], undone: [] };
    if (!active(side)) {
      return { lines: [`${context(side).name} isn't set up, so nothing was sent for ${count(side, wanted.length)}.`], undone: wanted };
    }
    return onSide(side, context(side), change, wanted);
  };
  const [movie, show] = await Promise.all([run(MOVIES, movies), run(SERIES, series)]);
  return { ok: true, lines: [...movie.lines, ...show.lines], undone: { movies: movie.undone, series: show.undone } };
}
