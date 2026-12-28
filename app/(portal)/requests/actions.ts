"use server";
// ============================================================
// AERIE — request mutations (server actions)
// Real Overseerr create/approve/decline when configured; no-ops in
// dev/mock so the modal flows still resolve.
// ============================================================
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { requireSection } from "@/lib/auth/permissions";
import { discoverForMember } from "@/lib/data/discover";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import type { Level, Section } from "@/lib/auth/sections";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { IntegrationError } from "@/lib/integrations/http";
import { overseerrCreateRequest, overseerrDeleteRequest, overseerrEditRequest, overseerrRequestDetails, overseerrReview, overseerrComment, overseerrUsers, overseerrUserQuota, overseerrMovieProfiles, overseerrTvProfiles, overseerrWatchlist, overseerrMediaByTmdb, sonarrSeasonQuality, sonarrSeriesMeta, radarrMovieMeta, tautulliShowTmdb, matchOverseerrUserId, bustCache } from "@/lib/integrations/clients";
import { QUALITY_PROFILES } from "@/lib/categories";
import type { AppUser, DiscoverItem, MediaArrDetail, MediaKind, QualityProfile, RequestStatus, SeasonQuality } from "@/lib/types";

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

/** Look up the explicit accountLinks override for a portal user (manual link wins). Throws if unreadable. */
async function linkedOverseerrUserId(portalUserId: string): Promise<number | undefined> {
  await ensureDb();
  const rows = await db.select({ id: schema.accountLinks.overseerrUserId }).from(schema.accountLinks).where(eq(schema.accountLinks.portalUserId, portalUserId)).limit(1);
  const v = rows[0]?.id;
  return v ? Number(v) : undefined;
}

/**
 * Resolve a portal user to an Overseerr user id for attribution:
 * explicit accountLinks override first, else match by email (case-insensitive).
 * `failed` means a read went wrong, so a missing id doesn't prove there is no account, and an
 * e-mail match may be standing in for a link that couldn't be read.
 */
async function resolveOverseerrUserId(user: AppUser): Promise<{ id?: number; failed: boolean }> {
  let failed = false;
  try {
    const override = await linkedOverseerrUserId(user.id);
    if (override) return { id: override, failed };
  } catch {
    failed = true;
  }
  try {
    return { id: matchOverseerrUserId(await overseerrUsers(), user.email), failed };
  } catch {
    return { failed: true };
  }
}

/** Upstream errors carry service names and hosts: only admins get them. */
function failure(user: AppUser, e: unknown, message: string, fallback: string): SubmitResult {
  if (user.role === "admin") return { ok: false, message };
  console.warn(`[requests] ${fallback} ${e instanceof Error ? e.message : String(e)}`);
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

async function canMutateRequest(user: AppUser, requestId: number): Promise<{ ok: true; status: RequestStatus } | { ok: false; message: string }> {
  const request = await overseerrRequestDetails(requestId);
  if (user.role === "admin") return { ok: true, status: request.status };

  const { id: userId } = await resolveOverseerrUserId(user);
  const ownsById = userId != null && request.requesterId === userId;
  const ownsByEmail = sameEmail(request.requesterEmail, user.email);
  return ownsById || ownsByEmail ? { ok: true, status: request.status } : { ok: false, message: "forbidden" };
}

export interface SubmitResult {
  ok: boolean;
  message: string;
  /** True when Overseerr auto-approved the request (no admin approval needed). */
  autoApproved?: boolean;
}

/** Return live quality profiles for the request modal. Falls back to static list when Overseerr is not configured. */
export async function getQualityProfiles(mediaType: "movie" | "tv"): Promise<QualityProfile[]> {
  const user = await permitted("requests", "write");
  if (!user) return [];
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

/** Create an Overseerr request for the signed-in user. */
export async function submitRequest(pick: DiscoverItem, seasons: number[], quality?: string): Promise<SubmitResult> {
  const user = await permitted("requests", "write");
  if (!user) return { ok: false, message: "You don't have permission to request titles." };
  if (!(await overseerrOn())) {
    // Dev/mock: nothing to persist; the modal shows its own success panel.
    return { ok: true, message: `Requested "${pick.title}" — pending approval` };
  }
  try {
    // The request is made as this account, so its approval rights and limits apply. Without it the
    // API key acts as Overseerr's first administrator: only an Aerie admin may fall back to that.
    const account = await resolveOverseerrUserId(user);
    const userId = account.failed ? undefined : account.id;
    if (!userId && user.role !== "admin") {
      return {
        ok: false,
        message: account.failed
          ? "Your request account could not be checked. Please try again."
          : "No request account is linked to you. Please ask the administrator.",
      };
    }
    // Quota gate: use Overseerr's authoritative restricted flag (respects rolling-window days).
    if (userId) {
      const quota = await overseerrUserQuota(userId);
      const isMovie = pick.kind !== "series";
      const q = isMovie ? quota.movie : quota.tv;
      if (q.restricted) {
        const label = isMovie ? "movie" : "TV";
        return { ok: false, message: `${label} request limit reached (${q.used}/${q.limit ?? "∞"})` };
      }
    }
    const profileId = quality && quality !== "default" ? (Number(quality) || undefined) : undefined;
    const created = await overseerrCreateRequest({
      tmdbId: Number(pick.id),
      mediaType: pick.kind === "series" ? "tv" : "movie",
      seasons: pick.kind === "series" ? seasons : undefined,
      userId,
      profileId,
    });
    // Overseerr request status 2 = approved (auto-approve); 1 = pending admin approval.
    const autoApproved = created.status === 2;
    bustCache("overseerr:requests");
    bustCache("overseerr:requestCounts");
    return {
      ok: true,
      autoApproved,
      message: autoApproved ? `Approved "${pick.title}"` : `Requested "${pick.title}"`,
    };
  } catch (e) {
    // Upstream errors carry host names and status codes: logged here, not passed on.
    console.warn(`[requests] request not created: ${e instanceof Error ? e.message : String(e)}${e instanceof IntegrationError && e.detail ? ` (${e.detail})` : ""}`);
    return { ok: false, message: "The request could not be sent. Please try again." };
  }
}

/** Approve or decline a request (`approvals` write). `id` is the snapshot's `os-<n>` id. */
export async function reviewRequest(id: string, action: "approve" | "decline", note?: string, mediaOverseerrId?: number): Promise<SubmitResult> {
  const user = await permitted("approvals", "write");
  if (!user) return { ok: false, message: "You don't have permission to approve or decline requests." };
  if (!(await overseerrOn())) return { ok: true, message: action === "approve" ? "Approved" : "Declined" };
  const numeric = parseRequestId(id);
  if (numeric == null) return { ok: true, message: "Updated" }; // mock id → no upstream
  try {
    await overseerrReview(numeric, action);
    if (note?.trim() && mediaOverseerrId) {
      // Post note as an Overseerr media comment — non-fatal if it fails.
      await overseerrComment(mediaOverseerrId, note.trim()).catch(() => undefined);
    }
    bustCache("overseerr:requests");
    bustCache("overseerr:requestCounts");
    return { ok: true, message: action === "approve" ? "Request approved" : "Request declined" };
  } catch (e) {
    return failure(user, e, e instanceof Error ? e.message : "Action failed", "The request could not be updated. Please try again.");
  }
}

/** Cancel/delete a request. Server-side ownership is enforced before using the shared Overseerr mutation path. */
export async function deleteRequest(id: string): Promise<SubmitResult> {
  const user = await permitted("requests", "write");
  if (!user) return { ok: false, message: "You don't have permission to cancel requests." };
  if (!(await overseerrOn())) return { ok: true, message: "Deleted" };
  const numeric = parseRequestId(id);
  if (numeric == null) return { ok: true, message: "Deleted" };
  try {
    const allowed = await canMutateRequest(user, numeric);
    if (!allowed.ok) return { ok: false, message: allowed.message };
    if (allowed.status !== "pending" && allowed.status !== "approved") {
      return { ok: false, message: "Cannot cancel this request" };
    }
    await overseerrDeleteRequest(numeric);
    bustCache("overseerr:requests");
    bustCache("overseerr:requestCounts");
    return { ok: true, message: "Request cancelled" };
  } catch (e) {
    const message = (e instanceof IntegrationError && e.detail) || (e instanceof Error ? e.message : "Could not cancel");
    return failure(user, e, message, "The request could not be cancelled. Please try again.");
  }
}

/** Edit an existing pending request (seasons + quality profile). */
export async function editRequest(id: string, seasons: number[], quality?: string): Promise<SubmitResult> {
  const user = await permitted("requests", "write");
  if (!user) return { ok: false, message: "You don't have permission to change requests." };
  if (!(await overseerrOn())) return { ok: true, message: "Updated" };
  const numeric = parseRequestId(id);
  if (numeric == null) return { ok: true, message: "Updated" };
  try {
    const allowed = await canMutateRequest(user, numeric);
    if (!allowed.ok) return { ok: false, message: allowed.message };
    if (allowed.status !== "pending") return { ok: false, message: "Only pending requests can be edited" };
    const profileId = quality && quality !== "default" ? (Number(quality) || undefined) : undefined;
    await overseerrEditRequest(numeric, { seasons, profileId });
    bustCache("overseerr:requests");
    bustCache("overseerr:requestCounts");
    return { ok: true, message: "Request updated" };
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

/** The Plex watchlist for the request modal. It is the administrator's own, so admins only. */
export async function getWatchlist(): Promise<DiscoverItem[]> {
  const user = await permitted("requests", "read");
  if (user?.role !== "admin" || !(await overseerrOn())) return [];
  return overseerrWatchlist().catch(() => []);
}
