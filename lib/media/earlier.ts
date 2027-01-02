// ============================================================
// AERIE — earlier requests, read a page at a time (server-only)
// One's own: what the current list leaves out (isEarlier). For
// approvers: everyone's decided requests, with where each stands.
// Both with those Overseerr no longer has (./removedRequests). The
// route checks the level.
// ============================================================
import "server-only";
import { inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { resolveOverseerrUserId } from "@/lib/auth/overseerrAccount";
import { atLeast } from "@/lib/auth/sections";
import { neutralArtwork } from "@/lib/data/redact";
import { nameOnly } from "@/lib/data/scrub";
import { overseerrFillDetails, overseerrUsers } from "@/lib/integrations/clients";
import { asMediaRequest, overseerrRequestPage } from "@/lib/integrations/clients/overseerr-requests";
import { getServiceSecret } from "@/lib/integrations/registry";
import { getDownloads } from "@/lib/media/downloads";
import { removedRequestsOf } from "@/lib/media/removedRequests";
import { movieFacts, seriesFacts } from "@/lib/media/requestFacts";
import { isEarlier, isRemoved, standingOf, type Decision, type Facts } from "@/lib/media/requestStatus";
import { tmdbSeries, withSeriesIds } from "@/lib/media/seriesIds";
import type { EarlierList, EarlierQuery, EarlierRequest, EarlierState, EarlierStatus } from "@/lib/media/earlierTypes";
import type { AppUser, MediaRequest } from "@/lib/types";

/** Requests in one answer. */
export const EARLIER_LIMIT = 25;
/** Requests read from Overseerr at a time, and how often at most for one answer. */
export const EARLIER_PAGE = 50;
export const EARLIER_MAX_PAGES = 6;
/** Titles read at once. */
const DETAILS_AT_ONCE = 10;

interface Stored extends Decision {
  by: string;
}

async function decisionsFor(ids: number[]): Promise<Map<number, Stored>> {
  if (ids.length === 0) return new Map();
  try {
    await ensureDb();
    const table = schema.requestDecisions;
    const rows = await db
      .select({ requestId: table.requestId, decision: table.decision, reason: table.reason, at: table.at, by: table.byUserId })
      .from(table)
      .where(inArray(table.requestId, ids));
    return new Map(rows.map((row) => [row.requestId, row]));
  } catch {
    return new Map();
  }
}

async function namesOf(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  try {
    await ensureDb();
    const rows = await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, ids));
    return new Map(rows.map((row) => [row.id, row.name]));
  } catch {
    return new Map();
  }
}

async function titled(requests: MediaRequest[]): Promise<MediaRequest[]> {
  const out: MediaRequest[] = [];
  for (let i = 0; i < requests.length; i += DETAILS_AT_ONCE) {
    const some = requests.slice(i, i + DETAILS_AT_ONCE);
    // Without the titles the list is still worth showing.
    out.push(...(await overseerrFillDetails(some).catch(() => some)));
  }
  return out;
}

/** The first `room` of them whose title holds `needle`; no more titles are read than that takes. */
async function matching<T extends { request: MediaRequest }>(found: T[], needle: string, room: number): Promise<T[]> {
  const hits: T[] = [];
  for (let i = 0; i < found.length && hits.length < room; i += DETAILS_AT_ONCE) {
    const some = found.slice(i, i + DETAILS_AT_ONCE);
    const named = await titled(some.map((f) => f.request));
    hits.push(...some.map((f, j) => ({ ...f, request: named[j] })).filter((f) => f.request.title.toLowerCase().includes(needle)));
  }
  return hits;
}

type Standing = ReturnType<typeof standingOf>;

function endOf(r: MediaRequest, facts: Facts, { state }: Standing): EarlierState {
  if (isRemoved(r, facts)) return "removed";
  if (state === "declined" || state === "partial") return state;
  return state === "ready" ? "here" : "approved";
}

/** The status filter a request falls under; a removed one is under none. */
function statusOf(r: MediaRequest, facts: Facts, { state }: Standing): EarlierStatus | undefined {
  if (isRemoved(r, facts)) return undefined;
  return state === "ready" || state === "declined" ? state : "way";
}

/**
 * Whether what Radarr or Sonarr say of an approved request could not be read just now. One that
 * isn't set up or is switched off is not among the queue's sources: nothing failed there.
 */
function unread(r: MediaRequest, facts: Facts): boolean {
  // These three are said without asking either.
  if (r.status === "declined" || r.status === "available" || r.status === "failed") return false;
  const [files, service] = r.kind === "movie" ? [facts.movies, "radarr"] : [facts.series, "sonarr"];
  if (!facts.downloads) return true;
  const source = facts.downloads.sources.find((s) => s.id === service);
  return source != null && (!source.ok || files == null);
}

async function people(): Promise<EarlierList["people"]> {
  const users = await overseerrUsers().catch(() => []);
  return users
    .map((u) => ({ id: u.id, name: nameOnly(u.displayName || u.plexUsername || u.email) || "Someone" }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

interface Row {
  request: MediaRequest;
  decision?: Stored;
  /** Absent for a stored one. */
  standing?: Standing;
  /** Its place in the page Overseerr answered with; absent for a stored one. */
  index?: number;
}

const askedTime = (iso: string | undefined) => Date.parse(iso ?? "") || 0;

/**
 * The stored ones between the found ones, by the date asked for. Neither list is reordered
 * (Overseerr pages by request number, not by date), so what is taken of each is its beginning
 * and reading on neither skips nor repeats one. A stored one older than `oldest` waits for a
 * later page.
 */
function merge(found: Row[], stored: MediaRequest[], oldest: number): Row[] {
  const out: Row[] = [];
  let s = 0;
  const upTo = (due: (at: number) => boolean) => {
    while (s < stored.length && due(askedTime(stored[s].createdAt))) out.push({ request: stored[s++] });
  };
  for (const row of found) {
    const own = askedTime(row.request.createdAt);
    upTo((at) => at > own);
    out.push(row);
  }
  upTo((at) => at >= oldest);
  return out;
}

export async function getEarlier(user: AppUser, query: EarlierQuery): Promise<EarlierList> {
  const empty: EarlierList = { items: [], ok: true, linked: true };
  if ((await getServiceSecret("overseerr")) == null) return empty;

  // Whose: the session's own account, or whoever an approver picked.
  let requestedBy = query.person;
  // In everyone's list it only marks one's own, so a failed lookup marks none.
  const account = await resolveOverseerrUserId(user);
  const own = !account.failed && account.id ? String(account.id) : undefined;
  if (!query.everyone) {
    if (account.failed) return { ...empty, ok: false };
    if (!account.id) return { ...empty, linked: false };
    requestedBy = account.id;
  }

  // Only everyone's list says how far a request is, so only it reads the queues.
  const [movies, series, downloads] = await Promise.all([
    movieFacts().catch(() => null),
    seriesFacts().catch(() => null),
    query.everyone ? getDownloads().catch(() => null) : null,
  ]);
  const facts: Facts = { movies, series, downloads };
  const status = query.everyone ? query.status : undefined;
  let uncertain = false;
  const needle = query.title?.trim().toLowerCase();
  // Those Overseerr no longer has, merged in by when they were asked for.
  // They are under no status.
  const removed = status ? [] : (await removedRequestsOf(requestedBy)).filter((r) => !needle || r.title.toLowerCase().includes(needle));
  let removedAt = query.removedFrom ?? 0;
  let nextRemoved: number | undefined;
  const rows: Row[] = [];
  let skip = query.from ?? 0;
  let next: number | undefined;

  for (let page = 0; page < EARLIER_MAX_PAGES; page++) {
    let read: Awaited<ReturnType<typeof overseerrRequestPage>>;
    try {
      read = await overseerrRequestPage({ take: EARLIER_PAGE, skip, requestedBy });
    } catch {
      // What was found stands; the rest can be asked for again.
      if (rows.length === 0) return { ...empty, ok: false };
      next = skip;
      nextRemoved = removedAt;
      break;
    }
    const { results, total } = read;
    const decisions = await decisionsFor(results.map((r) => r.id));
    let found: Row[] = results.flatMap((raw, index) => {
      // Overseerr filters by person itself; this makes sure of it.
      if (requestedBy && raw.requestedBy?.id !== requestedBy) return [];
      const request = asMediaRequest(raw);
      const decision = decisions.get(raw.id);
      if (query.everyone && request.status === "pending") return [];
      const standing = standingOf(request, facts);
      if (!query.everyone && !isEarlier(request, standing.state, facts, decision, Date.now())) return [];
      if (query.everyone) uncertain ||= unread(request, facts);
      if (status && statusOf(request, facts, standing) !== status) return [];
      return [{ request, decision, standing, index }];
    });
    const room = EARLIER_LIMIT - rows.length;
    if (needle) found = await matching(found, needle, room);
    const end = skip + results.length;
    const more = results.length > 0 && (total === undefined ? results.length === EARLIER_PAGE : end < total);
    // Where the next page is expected to begin; 0 when there is none.
    const oldest = more ? askedTime(results[results.length - 1].createdAt) : 0;
    const taken = merge(found, removed.slice(removedAt, removedAt + room), oldest).slice(0, room);
    rows.push(...taken);
    removedAt += taken.filter((r) => r.index === undefined).length;
    if (rows.length >= EARLIER_LIMIT) {
      const last = taken.findLast((r) => r.index !== undefined)?.index;
      const after = last === undefined ? skip : skip + last + 1;
      if (more || after < end || removedAt < removed.length) {
        next = after;
        nextRemoved = removedAt;
      }
      break;
    }
    skip = end;
    if (!more) break;
    if (page === EARLIER_MAX_PAGES - 1) {
      next = skip;
      nextRemoved = removedAt;
    }
  }

  const named = needle ? rows.map((r) => r.request) : await titled(rows.map((r) => r.request));
  const deciders = query.everyone ? await namesOf([...new Set(rows.flatMap((r) => (r.decision ? [r.decision.by] : [])))]) : new Map<string, string>();
  const listed: EarlierRequest[] = named.map((r, i) => {
    // A stored one was removed, whatever the library holds by now.
    const { standing } = rows[i];
    const state = standing ? endOf(r, facts, standing) : "removed";
    const stored = rows[i].decision;
    // A decision made again elsewhere leaves the old row behind.
    const decision = stored && (stored.decision === "declined") === (r.status === "declined") ? stored : undefined;
    const decidedBy = decision && nameOnly(deciders.get(decision.by));
    const now = query.everyone && state !== "removed" && standing;
    return {
      id: r.id,
      title: r.title,
      kind: r.kind,
      year: r.year || (r.createdAt ? new Date(r.createdAt).getFullYear() : 0),
      art: r.art,
      tmdbId: r.tmdbId,
      seasons: r.seasons,
      askedAt: r.createdAt,
      state,
      reason: state === "declined" ? withoutAddresses(decision?.reason) : undefined,
      ...(query.everyone ? { askedBy: nameOnly(r.requesterName) || "Someone" } : {}),
      ...(query.everyone && own === r.user ? { mine: true } : {}),
      ...(now ? { standing: { state: now.state, pct: now.pct, releaseDay: now.releaseDay, episodes: now.episodes } } : {}),
      ...(decidedBy ? { decidedBy } : {}),
    };
  });
  const items = atLeast(user.levels, "library", "read") ? await withSeriesIds(listed, tmdbSeries) : listed;
  const result: EarlierList = {
    ...empty,
    items,
    ...(next !== undefined ? { next } : {}),
    ...(nextRemoved ? { nextRemoved } : {}),
    ...(uncertain ? { uncertain } : {}),
    ...(query.everyone && !query.from && !query.removedFrom ? { people: await people() } : {}),
  };
  // Artwork links name their service; a member gets the neutral form.
  return user.role === "admin" ? result : neutralArtwork(result);
}

/** A reason is free text: an address typed into it stays here. */
const withoutAddresses = (text: string | null | undefined) => text?.replace(/[^\s<>()]+@[^\s<>()]+\.[^\s<>()]+/g, "…") || undefined;
