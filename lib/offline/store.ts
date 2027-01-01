// ============================================================
// AERIE — what this device keeps for use without a connection
// (client-safe). One localStorage entry, for one person: their own
// requests, the simple status and the last page, each at most 7 days.
// public/offline.html reads the same entry and repeats these names and
// the age limit (it can't import modules), keep the two alike.
// Sign-out removes the entry, and a writer may only add to the entry it
// started with, so a late answer never brings deleted data back.
// ============================================================
import { isAppPath } from "@/lib/notifications/path";

export const STORE_KEY = "aerie.offline";
/** Set from sign-out until the sign-in page shows: the server may not have heard of it yet.
 *  It says nothing about who left. */
export const PENDING_KEY = "aerie.signout";
/** Kept across sign-out: not personal. */
const KEEP = new Set(["aerie.theme", PENDING_KEY]);
export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface OfflineRequest {
  title: string;
  year: number;
  /** Where it stands, in words. */
  text: string;
}
export interface OfflineStatus {
  headline: string;
  detail: string;
  answers: { title: string; word: string; text: string; tone: string }[];
}
export interface OfflineData {
  /** Not the id itself, which is an e-mail address: see `ownerOf()`. */
  owner: string;
  /** Changes whenever the entry is made anew. */
  token: string;
  requests?: { at: number; items: OfflineRequest[] };
  status?: { at: number; value: OfflineStatus };
  path?: { at: number; href: string };
}

/** A short fingerprint, enough to tell two people apart without keeping an address (cyrb53). */
function ownerOf(userId: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < userId.length; i++) {
    const c = userId.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

export function read(): OfflineData | null {
  try {
    const data = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null") as OfflineData | null;
    return data && typeof data.owner === "string" && typeof data.token === "string" ? data : null;
  } catch {
    return null;
  }
}

function put(data: OfflineData): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(data));
  } catch {
    // No room or no storage: there is just no last known state.
  }
}

/** Without what is older than 7 days (or claims to be from the future). */
function fresh(data: OfflineData, now = Date.now()): OfflineData {
  const ok = (part?: { at: number }) => !!part && now - part.at <= MAX_AGE_MS && part.at - now <= MAX_AGE_MS;
  return {
    owner: data.owner,
    token: data.token,
    ...(ok(data.requests) ? { requests: data.requests } : {}),
    ...(ok(data.status) ? { status: data.status } : {}),
    ...(ok(data.path) ? { path: data.path } : {}),
  };
}

/** Deletes everything personal this app keeps in the browser. Never throws. */
export function forget(): void {
  for (const store of ["localStorage", "sessionStorage"] as const) {
    try {
      const at = window[store];
      const keys = Array.from({ length: at.length }, (_, i) => at.key(i) ?? "");
      for (const key of keys) if (key.startsWith("aerie.") && !KEEP.has(key)) at.removeItem(key);
    } catch {
      // Storage that can't be read holds nothing of ours.
    }
  }
}

/** Makes the entry `userId`'s: someone else's is deleted, along with their other traces. */
export function claim(userId: string): void {
  const data = read();
  const owner = ownerOf(userId);
  if (data?.owner === owner) return put(fresh(data));
  if (data) forget();
  put({ owner, token: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}` });
}

/** The entry to write to later, or null when there is none for `userId`. */
export function ticket(userId: string): string | null {
  const data = read();
  return data?.owner === ownerOf(userId) ? data.token : null;
}

/** Writes only into the entry `token` came from: not after sign-out or for someone else. */
export function write(token: string | null, patch: Partial<Pick<OfflineData, "requests" | "status" | "path">>): void {
  const data = read();
  if (!token || data?.token !== token) return;
  put(fresh({ ...data, ...patch }));
}

/** The page to return to, if it is still a path inside Aerie. */
export function lastPath(userId: string): string | null {
  const data = read();
  if (data?.owner !== ownerOf(userId)) return null;
  const href = fresh(data).path?.href;
  return isAppPath(href) && !/^\/(login|api|offline)/.test(href) ? href : null;
}

export function pendingSignOut(): boolean {
  try {
    return localStorage.getItem(PENDING_KEY) != null;
  } catch {
    return false;
  }
}

export function setPendingSignOut(pending: boolean): void {
  try {
    if (pending) localStorage.setItem(PENDING_KEY, "1");
    else localStorage.removeItem(PENDING_KEY);
  } catch {
    // Without storage there is nothing to remember it with.
  }
}
