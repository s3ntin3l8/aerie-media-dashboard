"use server";
// ============================================================
// AERIE — request mutations (server actions)
// Every action checks the section level itself; what is asked for is
// read again from Overseerr before anything is sent.
// ============================================================
import { runOperation } from "@/lib/admin/operations";
import { resolveOverseerrUserId } from "@/lib/auth/overseerrAccount";
import { requireSection } from "@/lib/auth/permissions";
import { discoverForMember } from "@/lib/data/discover";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { atLeast, type Level, type Section } from "@/lib/auth/sections";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { knownTitle } from "@/lib/integrations/clients/knownTitle";
import { IntegrationError } from "@/lib/integrations/http";
import { bustCachePrefix } from "@/lib/integrations/clients/cache";
import { PERSON_REQUESTS_KEY } from "@/lib/integrations/clients/overseerr-requests";
import { overseerrCreateRequest, overseerrDeleteRequest, overseerrEditRequest, overseerrRequestDetails, overseerrReview, overseerrMovieProfiles, overseerrTvProfiles, overseerrMediaByTmdb, sonarrSeasonQuality, sonarrSeriesMeta, radarrMovieMeta, tautulliShowTmdb, bustCache, watchlistCacheKey } from "@/lib/integrations/clients";
import { oneAtATime } from "@/lib/issues/queue";
import { logText } from "@/lib/logText";
import { movieFacts, seriesFacts } from "@/lib/media/requestFacts";
import { someHere } from "@/lib/media/requestStatus";
import { refusal, type RequestOptions } from "@/lib/requests/dialog";
import { readQuota, readTitle, type OwnRequest } from "@/lib/requests/options";
import { MAX_REASON } from "@/lib/requests/waitingTypes";
import { QUALITY_PROFILES } from "@/lib/categories";
import type { OverseerrRequestDetails } from "@/lib/integrations/clients";
import type { AppUser, DiscoverItem, MediaArrDetail, MediaKind, QualityProfile, SeasonQuality } from "@/lib/types";

const DISCOVER_CACHES = ["trending", "popularMovies", "popularTv"].map((k) => `overseerr:discover:${k}`);

async function overseerrOn(): Promise<boolean> {
  return (await getServiceSecret("overseerr")) != null;
}

/** The signed-in user, or null when their level on `section` is too low. */
async function permitted(section: Section, level: Level): Promise<AppUser | null> {
  try {
    return await requireSection(section, level);
  } catch (e) {
    if (e instanceof Error && e.message === "forbidden") return null;
    throw e;
  }
}

/** Upstream errors carry service names and hosts: only admins get them. */
function failure(user: AppUser, e: unknown, message: string, fallback: string): SubmitResult {
  if (user.role === "admin") return { ok: false, message };
  console.warn(`[requests] ${fallback} ${logText(e)}`);
  return { ok: false, message: fallback };
}

function parseRequestId(id: string): number | null {
  const numeric = Number(id.replace(/^os-/, ""));
  return Number.isFinite(numeric) ? numeric : null;
}

function sameEmail(a: string | undefined, b: string | undefined): boolean {
  const left = a?.trim().toLowerCase();
  const right = b?.trim().toLowerCase();
  return Boolean(left && right && left === right);
}

async function canMutateRequest(user: AppUser, requestId: number): Promise<{ ok: true; request: OverseerrRequestDetails } | { ok: false; message: string }> {
  const request = await overseerrRequestDetails(requestId);
  return (await actsFor(user, request)) ? { ok: true, request } : { ok: false, message: "forbidden" };
}

/** Whether the request is theirs to change: their own, or anyone's for an admin. */
async function actsFor(user: AppUser, request: OverseerrRequestDetails): Promise<boolean> {
  if (user.role === "admin") return true;
  const { id: userId } = await resolveOverseerrUserId(user);
  const ownsById = userId != null && request.requesterId === userId;
  return ownsById || sameEmail(request.requesterEmail, user.email);
}

/** The account a new request is made as, or why none can be. */
type Account = { ok: true; id?: number } | { ok: false; unlinked: boolean; message: string };

async function requestAccount(user: AppUser): Promise<Account> {
  // The request is made as this account, so its approval rights and limits apply. Without it the
  // API key acts as Overseerr's first administrator: only an Aerie admin may fall back to that.
  const account = await resolveOverseerrUserId(user);
  const id = account.failed ? undefined : account.id;
  if (id || user.role === "admin") return { ok: true, id };
  return account.failed
    ? { ok: false, unlinked: false, message: "Your request account could not be checked. Please try again." }
    : { ok: false, unlinked: true, message: "No request account is linked to you. Please ask the administrator." };
}

/** Choosing a profile is for people who manage the library; anyone else's choice is dropped. */
function profileFor(user: AppUser, quality: string | undefined): number | undefined {
  if (!quality || !atLeast(user.levels, "library", "write")) return undefined;
  const id = Number(quality);
  return Number.isInteger(id) && id > 0 ? id : undefined;
}

const seasonNumbers = (seasons: unknown): number[] =>
  Array.isArray(seasons) ? [...new Set(seasons.filter((n): n is number => Number.isInteger(n) && n >= 0))].sort((x, y) => x - y) : [];

function bustRequests() {
  bustCache("overseerr:requests");
  bustCachePrefix(PERSON_REQUESTS_KEY);
  bustCache("overseerr:requests:pending");
}

const ownRequest = (request: OverseerrRequestDetails): OwnRequest => ({ id: request.id, seasons: request.seasons ?? [], createdAt: request.createdAt });

export interface SubmitResult {
  ok: boolean;
  message: string;
  /** True when Overseerr auto-approved the request (no admin approval needed). */
  autoApproved?: boolean;
}

/** Return live quality profiles for the request dialog. Falls back to static list when Overseerr is not configured. */
export async function getQualityProfiles(mediaType: "movie" | "tv"): Promise<QualityProfile[]> {
  const user = await permitted("requests", "write");
  if (!user || !atLeast(user.levels, "library", "write")) return [];
  if (!(await overseerrOn())) return QUALITY_PROFILES;
  const profiles = mediaType === "movie"
    ? await overseerrMovieProfiles().catch(() => [])
    : await overseerrTvProfiles().catch(() => []);
  const list = profiles.length > 0 ? profiles : QUALITY_PROFILES;
  // The default entry names Overseerr, which the person may not see.
  const sees = await getServiceAccess(user);
  const overseerr = (await getServiceConfigs()).find((c) => c.id === "overseerr");
  return !overseerr || sees(overseerr) ? list : list.map((p) => ({ ...p, sub: p.sub.replace("Overseerr default", "Default") }));
}

const UNREADABLE = "That couldn’t be checked right now. Please try again.";

/**
 * What the request dialog shows: for a new request the title given, for a change the request's
 * own title. The same rules are applied again when it is sent.
 */
export async function getRequestOptions(input: { tmdbId?: number; kind?: MediaKind; requestId?: string }): Promise<RequestOptions> {
  const user = await permitted("requests", "write");
  if (!user) return { status: "failed", message: "You don't have permission to request titles." };
  try {
    if (!(await overseerrOn())) return { status: "failed", message: "Requests aren’t set up." };
    let tmdbId = input.tmdbId;
    let kind = input.kind;
    let own: OwnRequest | undefined;
    let accountId: number | undefined;
    if (input.requestId != null) {
      const numeric = parseRequestId(input.requestId);
      const allowed = numeric == null ? null : await canMutateRequest(user, numeric);
      if (!allowed?.ok) return { status: "failed", message: "You can’t change this request." };
      if (allowed.request.status !== "pending") return { status: "failed", message: "Only a request still waiting for an OK can be changed." };
      ({ tmdbId, kind, requesterId: accountId } = allowed.request);
      own = ownRequest(allowed.request);
    } else {
      const account = await requestAccount(user);
      if (!account.ok) return account.unlinked ? { status: "no-account" } : { status: "failed", message: account.message };
      accountId = account.id;
    }
    if (!tmdbId || !Number.isInteger(tmdbId) || (kind !== "movie" && kind !== "series")) return { status: "failed", message: UNREADABLE };
    const [title, quota] = await Promise.all([
      readTitle(tmdbId, kind, own),
      accountId ? readQuota(accountId, kind, own) : null,
    ]);
    return { status: "ready", kind, tmdbId, ...title, quota, own: own?.seasons ?? [] };
  } catch (e) {
    console.warn(`[requests] options: ${logText(e)}`);
    return { status: "failed", message: UNREADABLE };
  }
}

/**
 * Create an Overseerr request for the signed-in user. Only the title's id and kind, the season
 * numbers and the profile are taken from the browser; the rest is read here.
 */
export async function submitRequest(pick: Pick<DiscoverItem, "id" | "kind">, seasons: number[], quality?: string): Promise<SubmitResult> {
  const user = await permitted("requests", "write");
  if (!user) return { ok: false, message: "You don't have permission to request titles." };
  if (!(await overseerrOn())) return { ok: false, message: "Requests aren’t set up." };
  const tmdbId = Number(pick?.id);
  const kind = pick?.kind;
  if (!Number.isInteger(tmdbId) || tmdbId <= 0 || (kind !== "movie" && kind !== "series")) {
    return { ok: false, message: "That title can’t be requested." };
  }
  try {
    const account = await requestAccount(user);
    if (!account.ok) return { ok: false, message: account.message };
    const userId = account.id;
    // One person's requests are checked and sent one at a time, so two at once can't both pass the limit.
    return await oneAtATime(`requester:${userId ?? "api"}`, async (): Promise<SubmitResult> => {
      const chosen = kind === "series" ? seasonNumbers(seasons) : [];
      const [title, quota] = await Promise.all([readTitle(tmdbId, kind), userId ? readQuota(userId, kind) : null]);
      const refused = refusal(kind, title, chosen, quota);
      if (refused) return { ok: false, message: refused };
      const created = await overseerrCreateRequest({
        tmdbId,
        mediaType: kind === "series" ? "tv" : "movie",
        seasons: kind === "series" ? chosen : undefined,
        userId,
        profileId: profileFor(user, quality),
      });
      bustRequests();
      for (const key of DISCOVER_CACHES) bustCache(key);
      if (userId) {
        bustCache(watchlistCacheKey(userId));
        bustCache(`overseerr:quota:${userId}`);
      }
      // Overseerr request status 2 = approved (auto-approve); 1 = pending admin approval.
      const autoApproved = created.status === 2;
      return { ok: true, autoApproved, message: `${autoApproved ? "Approved" : "Requested"} "${title.title}"` };
    });
  } catch (e) {
    // Upstream errors carry host names and status codes: logged here, not passed on.
    console.warn(`[requests] request not created: ${logText(e)}${e instanceof IntegrationError && e.detail ? ` (${logText(e.detail)})` : ""}`);
    return { ok: false, message: "The request could not be sent. Please try again." };
  }
}

/** `decided` is true when there was nothing left to decide, so the list is read again. */
export interface ReviewResult extends SubmitResult {
  decided?: boolean;
}

const ALREADY_DECIDED: ReviewResult = { ok: false, decided: true, message: "Someone else has already decided this request." };

/** The decision for the person who asked to read (lib/media/myRequests.ts). False when it wasn't saved. */
async function saveDecision(requestId: number, decision: "approved" | "declined", reason: string | null, byUserId: string): Promise<boolean> {
  try {
    await ensureDb();
    const row = { decision, reason, byUserId, at: new Date() };
    await db.insert(schema.requestDecisions).values({ requestId, ...row }).onConflictDoUpdate({ target: schema.requestDecisions.requestId, set: row });
    return true;
  } catch (e) {
    console.warn(`[requests] decision not saved: ${logText(e)}`);
    return false;
  }
}

/**
 * Approve or decline a waiting request (`approvals` write). `id` is the `os-<n>` id; declining
 * needs a reason, which the person who asked reads.
 */
export async function reviewRequest(id: string, action: "approve" | "decline", reason?: string): Promise<ReviewResult> {
  const user = await permitted("approvals", "write");
  if (!user) return { ok: false, message: "You don't have permission to approve or decline requests." };
  if (action !== "approve" && action !== "decline") return { ok: false, message: "That can’t be done." };
  const why = action === "decline" ? String(reason ?? "").trim() : "";
  if (action === "decline" && !why) return { ok: false, message: "Please say why, so they know." };
  if (why.length > MAX_REASON) return { ok: false, message: `Please keep the reason under ${MAX_REASON} characters.` };
  if (!(await overseerrOn())) return { ok: false, message: "Requests aren’t set up." };
  const numeric = parseRequestId(id);
  if (numeric == null) return { ok: false, message: "That request can’t be found." };
  const done = action === "approve" ? "Request approved" : "Request declined";
  try {
    return await oneAtATime(`decide:${numeric}`, async (): Promise<ReviewResult> => {
      let request: OverseerrRequestDetails;
      try {
        request = await overseerrRequestDetails(numeric);
      } catch (e) {
        if (!(e instanceof IntegrationError && e.status === 404)) throw e;
        bustRequests();
        return { ok: false, decided: true, message: "This request no longer exists." };
      }
      if (request.status !== "pending") {
        bustRequests();
        return ALREADY_DECIDED;
      }
      await runOperation({ action: `${action} request`, serviceId: "overseerr", target: knownTitle(request.kind, request.tmdbId) ?? `request ${numeric}`, section: "approvals" }, () => overseerrReview(numeric, action));
      bustRequests();
      for (const key of DISCOVER_CACHES) bustCache(key);
      if (request.requesterId) bustCache(`overseerr:quota:${request.requesterId}`);
      const saved = await saveDecision(numeric, action === "approve" ? "approved" : "declined", why || null, user.id);
      return { ok: true, message: !saved && why ? "Request declined, but the reason wasn’t saved." : done };
    });
  } catch (e) {
    return failure(user, e, e instanceof Error ? e.message : "Action failed", "The request could not be updated. Please try again.");
  }
}

/** Episodes or a file Overseerr may not know of yet. Unreadable counts as none. */
async function partlyHere(request: OverseerrRequestDetails): Promise<boolean> {
  const movie = request.kind === "movie";
  const [movies, series] = await Promise.all([
    movie ? movieFacts().catch(() => null) : null,
    movie ? null : seriesFacts().catch(() => null),
  ]);
  return someHere(request, { movies, series, downloads: null });
}

/**
 * Cancel one's own waiting request (`requests` write), or remove an approved one that isn't here
 * yet: one's own with `library` write too, anyone's with `approvals` read and `library` write, but
 * then only while none of it is here.
 * Removing an approved request is logged.
 */
export async function deleteRequest(id: string): Promise<SubmitResult> {
  const asker = await permitted("requests", "write");
  const user = asker ?? (await permitted("approvals", "read"));
  const manages = user != null && atLeast(user.levels, "library", "write");
  const removesAny = manages && atLeast(user.levels, "approvals", "read");
  if (!user || (!asker && !removesAny)) return { ok: false, message: "You don't have permission to cancel requests." };
  if (!(await overseerrOn())) return { ok: true, message: "Deleted" };
  const numeric = parseRequestId(id);
  if (numeric == null) return { ok: true, message: "Deleted" };
  let approved = false;
  try {
    return await oneAtATime(`decide:${numeric}`, async (): Promise<SubmitResult> => {
      let request: OverseerrRequestDetails;
      try {
        request = await overseerrRequestDetails(numeric);
      } catch (e) {
        if (!(e instanceof IntegrationError && e.status === 404)) throw e;
        bustRequests();
        return { ok: true, message: "That request was already removed." };
      }
      approved = request.status !== "pending";
      const theirs = asker != null && (await actsFor(user, request));
      if (!theirs && !(removesAny && approved)) return { ok: false, message: "forbidden" };
      if (request.status === "available" || request.status === "declined") {
        return { ok: false, message: "This request is already here or was declined, so it can't be removed." };
      }
      // Deleting an approved request doesn't stop its download, so only someone who can is allowed to.
      if (approved && !manages) {
        return { ok: false, message: "This request is already approved, so it can't be cancelled any more." };
      }
      if (approved && !theirs && (request.partial || (await partlyHere(request)))) {
        return { ok: false, message: "Some of this is already here, so the request can't be removed." };
      }
      const remove = () => overseerrDeleteRequest(numeric);
      if (approved) {
        const target = knownTitle(request.kind, request.tmdbId) ?? `request ${numeric}`;
        await runOperation({ action: "Remove request", serviceId: "overseerr", target, section: "library" }, remove);
      } else {
        await remove();
      }
      bustRequests();
      for (const key of DISCOVER_CACHES) bustCache(key);
      if (request.requesterId) bustCache(`overseerr:quota:${request.requesterId}`);
      return { ok: true, message: approved ? "Request removed" : "Request cancelled" };
    });
  } catch (e) {
    const message = (e instanceof IntegrationError && e.detail) || (e instanceof Error ? e.message : "Could not cancel");
    return failure(user, e, message, `The request could not be ${approved ? "removed" : "cancelled"}. Please try again.`);
  }
}

/** Edit an existing pending request (seasons + quality profile), by the same rules as a new one. */
export async function editRequest(id: string, seasons: number[], quality?: string): Promise<SubmitResult> {
  const user = await permitted("requests", "write");
  if (!user) return { ok: false, message: "You don't have permission to change requests." };
  if (!(await overseerrOn())) return { ok: false, message: "Requests aren’t set up." };
  const numeric = parseRequestId(id);
  if (numeric == null) return { ok: false, message: "That request can’t be changed." };
  try {
    const allowed = await canMutateRequest(user, numeric);
    if (!allowed.ok) return { ok: false, message: allowed.message };
    const request = allowed.request;
    const { tmdbId, kind, requesterId } = request;
    if (request.status !== "pending") return { ok: false, message: "Only pending requests can be edited" };
    if (!tmdbId) return { ok: false, message: "That request can’t be changed." };
    return await oneAtATime(`requester:${requesterId ?? "api"}`, async (): Promise<SubmitResult> => {
      const chosen = kind === "series" ? seasonNumbers(seasons) : [];
      // A movie's request only has its profile to change.
      if (kind === "series") {
        const own = ownRequest(request);
        const [title, quota] = await Promise.all([readTitle(tmdbId, kind, own), requesterId ? readQuota(requesterId, kind, own) : null]);
        const refused = refusal(kind, title, chosen, quota);
        if (refused) return { ok: false, message: refused };
      }
      await overseerrEditRequest(numeric, {
        mediaType: kind === "series" ? "tv" : "movie",
        seasons: kind === "series" ? chosen : undefined,
        profileId: profileFor(user, quality),
      });
      bustRequests();
      if (requesterId) bustCache(`overseerr:quota:${requesterId}`);
      return { ok: true, message: "Request updated" };
    });
  } catch (e) {
    return failure(user, e, e instanceof Error ? e.message : "Could not update", "The request could not be updated. Please try again.");
  }
}

/**
 * Per-season downloaded quality for an available series, by its Sonarr id
 * (MediaRequest.arrId). Lazy-loaded by the detail modal; empty on missing config.
 */
export async function getSeasonQuality(seriesArrId: number): Promise<SeasonQuality[]> {
  if (!(await permitted("library", "read"))) return [];
  if (!seriesArrId || !(await getServiceSecret("sonarr"))) return [];
  return sonarrSeasonQuality(seriesArrId).catch(() => []);
}

/**
 * Live Sonarr/Radarr detail (monitored / downloaded / quality) for the detail modal,
 * merged with Overseerr state client-side. Lazy-loaded on modal open.
 *  - movie → Radarr by tmdbId (monitored/hasFile/fileInfo)
 *  - series → Sonarr by arrId (monitored/hasFile + per-season quality); needs arrId
 * Returns {} when the relevant *arr isn't configured or the id is missing.
 */
export async function getMediaDetail(input: { tmdbId?: number; kind: MediaKind; arrId?: number }): Promise<MediaArrDetail> {
  try {
    if (!(await permitted("library", "read"))) return {};
    if (input.kind === "movie") {
      if (!input.tmdbId || !(await getServiceSecret("radarr"))) return {};
      return await radarrMovieMeta(input.tmdbId);
    }
    if (input.kind === "series") {
      if (!input.arrId || !(await getServiceSecret("sonarr"))) return {};
      const [meta, seasons] = await Promise.all([
        sonarrSeriesMeta(input.arrId).catch(() => ({})),
        sonarrSeasonQuality(input.arrId).catch(() => [] as SeasonQuality[]),
      ]);
      return { ...meta, seasons };
    }
    return {};
  } catch {
    return {};
  }
}

/**
 * Resolve a library item (Now Playing / Recently Added — which carry only a TMDB id
 * or a Plex rating key) into a full DiscoverItem so the detail modal can open. For
 * series without a direct TMDB id, resolve the show's TMDB from the grandparent
 * rating key via Tautulli. Returns null when Overseerr is off or nothing resolves.
 */
export async function resolveDiscoverItem(hint: { kind: MediaKind; tmdbId?: number; grandparentRatingKey?: string }): Promise<DiscoverItem | null> {
  const user = await permitted("library", "read");
  if (!user || !(await overseerrOn())) return null;
  try {
    let tmdbId = hint.tmdbId;
    if (!tmdbId && hint.kind === "series" && hint.grandparentRatingKey && (await getServiceSecret("tautulli"))) {
      tmdbId = await tautulliShowTmdb(hint.grandparentRatingKey).catch(() => undefined);
    }
    if (!tmdbId) return null;
    const item = await overseerrMediaByTmdb(tmdbId, hint.kind);
    return item && user.role !== "admin" ? (await discoverForMember([item], user))[0] : item;
  } catch {
    return null;
  }
}
