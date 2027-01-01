// ============================================================
// AERIE — the apps opened last on this device, the newest first
// Offered by the search menu. An aerie. key, so sign-out deletes it.
// ============================================================

export const RECENT_APPS_KEY = "aerie.recentServices";
export const MAX_RECENT_APPS = 4;

export function readRecentApps(): string[] {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(RECENT_APPS_KEY) ?? "[]");
    return Array.isArray(all) ? all.filter((id): id is string => typeof id === "string").slice(0, MAX_RECENT_APPS) : [];
  } catch {
    return [];
  }
}

/** Puts `id` first and returns the new list. */
export function rememberRecentApp(id: string): string[] {
  const next = [id, ...readRecentApps().filter((other) => other !== id)].slice(0, MAX_RECENT_APPS);
  try {
    localStorage.setItem(RECENT_APPS_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}
