// ============================================================
// AERIE — where an app or a title was opened from (client only)
// The browser's Back can't lead there: moving around inside a frame
// adds to the same history. So Aerie keeps the address itself, in
// sessionStorage, so a reload keeps it. What is read from storage is
// used to navigate: only a path inside Aerie that isn't an app's.
// ============================================================
import { isAppPath } from "@/lib/notifications/path";

export interface Origin {
  href: string;
  /** The page's name, for "Back to …". */
  label: string;
}

const APPS = "aerie.appOrigin";
const TITLES = "aerie.titleOrigin";
const listeners = new Set<() => void>();

/** Told whenever something is remembered or forgotten. */
export function subscribeOrigins(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function isOrigin(value: unknown): value is Origin {
  if (!value || typeof value !== "object") return false;
  const { href, label } = value as Partial<Origin>;
  if (!isAppPath(href) || typeof label !== "string") return false;
  // Read as a browser would, so "/x/../s/y" is an app's too.
  return !new URL(href, "https://aerie.invalid").pathname.startsWith("/s/");
}

function readAll(store: string): Record<string, unknown> {
  try {
    const all: unknown = JSON.parse(window.sessionStorage.getItem(store) ?? "{}");
    return all && typeof all === "object" ? (all as Record<string, unknown>) : {};
  } catch {
    // Unavailable or not ours: nothing is remembered.
    return {};
  }
}

function put(store: string, key: string, origin: Origin | null): void {
  const all = readAll(store);
  if (origin && isOrigin(origin)) all[key] = origin;
  else delete all[key];
  try {
    window.sessionStorage.setItem(store, JSON.stringify(all));
  } catch {
    // Without storage there is no way back; the link still works.
  }
  listeners.forEach((l) => l());
}

function get(store: string, key: string): Origin | null {
  const all = readAll(store);
  const found = Object.hasOwn(all, key) ? all[key] : null;
  return isOrigin(found) ? found : null;
}

/** An address that may not be kept forgets the one before: a wrong way back is worse than none. */
export const rememberOrigin = (appId: string, origin: Origin): void => put(APPS, appId, origin);
export const originFor = (appId: string): Origin | null => get(APPS, appId);
export const forgetOrigin = (appId: string): void => put(APPS, appId, null);

/** The same for a title's page, by its path. */
export const rememberTitleOrigin = (path: string, origin: Origin): void => put(TITLES, path, origin);
export const titleOriginFor = (path: string): Origin | null => get(TITLES, path);
export const forgetTitleOrigin = (path: string): void => put(TITLES, path, null);

const PAGES: Record<string, string> = {
  "": "Discover",
  dashboard: "Home",
  library: "Library",
  requests: "Requests",
  following: "Following",
  downloads: "Downloads",
  system: "System",
  status: "Status",
  admin: "Settings",
};

/** What a page is called when whoever links from it has no better name. */
export function pageName(pathname: string): string {
  if (/^\/library\/(movie|series)\//.test(pathname)) return "the title";
  return PAGES[pathname.split("/")[1] ?? ""] ?? "the page before";
}

/** An app's address, at a path of its own when given. */
export const appHref = (id: string, at?: string): string => (at ? `/s/${id}?at=${encodeURIComponent(at)}` : `/s/${id}`);
