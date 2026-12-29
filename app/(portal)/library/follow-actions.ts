"use server";
// ============================================================
// AERIE — follow a series (server actions)
// Needs `library` read, only ever for the signed-in person. Aerie's
// own data: nothing here changes another service.
// ============================================================
import { requireSection } from "@/lib/auth/permissions";
import { inLibrary, serviceOn } from "@/lib/follows/library";
import { addFollow, isFollowing, removeFollow } from "@/lib/follows/store";
import { logText } from "@/lib/logText";
import { addDeviceKind } from "@/lib/notifications/devices";
import type { AppUser } from "@/lib/types";

export interface FollowState {
  following: boolean;
  /** Whether new episodes can be told of at all, as this instance is set up. */
  available: boolean;
}

export type FollowResult = { ok: true; following: boolean; deviceReady: boolean } | { ok: false; message: string };

const RETRY = "That didn't work. Please try again.";

const isId = (id: unknown): id is number => Number.isInteger(id) && (id as number) > 0;

async function reader(): Promise<AppUser | null> {
  try {
    return await requireSection("library", "read");
  } catch (e) {
    if (e instanceof Error && e.message === "forbidden") return null;
    throw e;
  }
}

/** Technical reasons are for admins. */
function failure(user: AppUser, e: unknown): FollowResult {
  console.warn(`[follows] ${logText(e)}`);
  return { ok: false, message: user.role === "admin" ? logText(e) : RETRY };
}

/** Null when the person may not follow, or it can't be read. */
export async function getFollowStateAction(tvdbId: number): Promise<FollowState | null> {
  const user = await reader();
  if (!user || !isId(tvdbId)) return null;
  try {
    const [following, sonarr, overseerr, plex, jellyfin] = await Promise.all([
      isFollowing(user.id, tvdbId),
      serviceOn("sonarr"),
      serviceOn("overseerr"),
      serviceOn("tautulli"),
      serviceOn("jellyfin"),
    ]);
    return { following, available: sonarr && overseerr && (plex || jellyfin) };
  } catch (e) {
    failure(user, e);
    return null;
  }
}

/** `endpoint` is this browser's subscription, when it has one: following turns its kind on there. */
export async function followSeriesAction(tvdbId: number, endpoint: string | null): Promise<FollowResult> {
  const user = await reader();
  if (!user) return { ok: false, message: "You may not follow series." };
  if (!isId(tvdbId)) return { ok: false, message: RETRY };
  try {
    if (!(await inLibrary(tvdbId))) return { ok: false, message: "This series isn't in the library." };
    await addFollow(user.id, tvdbId);
  } catch (e) {
    return failure(user, e);
  }
  let deviceReady = false;
  try {
    if (typeof endpoint === "string") deviceReady = await addDeviceKind(user.id, user.levels, endpoint, "follows");
  } catch (e) {
    console.warn(`[follows] device not updated: ${logText(e)}`);
  }
  return { ok: true, following: true, deviceReady };
}

export async function unfollowSeriesAction(tvdbId: number): Promise<FollowResult> {
  const user = await reader();
  if (!user) return { ok: false, message: "You may not follow series." };
  if (!isId(tvdbId)) return { ok: false, message: RETRY };
  try {
    await removeFollow(user.id, tvdbId);
    return { ok: true, following: false, deviceReady: false };
  } catch (e) {
    return failure(user, e);
  }
}
