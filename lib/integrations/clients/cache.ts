// ============================================================
// AERIE — shared TTL cache infrastructure (server-only)
// Generic in-process TTL cache for slow-changing upstream reads. getSnapshot()
// polls every 3–12s, but disk space / calendars / leaderboards / issues change on
// the order of minutes-to-hours — caching avoids hammering self-hosted upstreams.
// Only successful results are cached (fn throws before we store), so a transient
// failure (turned into null by the facade's safe()) retries on the next poll.
// ============================================================
import "server-only";

interface Store {
  values: Map<string, { at: number; value: unknown }>;
  inflight: Map<string, Promise<unknown>>;
}

// One store per process, not per module: Next loads this module separately for server actions and for
// route handlers, so with a module-scope Map an action's bustCache() never reached what a route reads.
const shared = globalThis as typeof globalThis & { __aerieTtlCache?: Store };
const { values: ttlCache, inflight: ttlInflight } = (shared.__aerieTtlCache ??= { values: new Map(), inflight: new Map() });

/** `stale: false`: after the TTL the answer is awaited, so a failure shows instead of the old value. */
export async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>, { stale = true } = {}): Promise<T> {
  const hit = ttlCache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  // Coalesce concurrent refreshes so overlapping polls don't stack duplicate upstream calls.
  let refresh = ttlInflight.get(key) as Promise<T> | undefined;
  if (!refresh) {
    const started: Promise<T> = fn()
      .then((value) => {
        // Busted meanwhile: this read may be from before the change, so it isn't kept.
        if (ttlInflight.get(key) === started) ttlCache.set(key, { at: Date.now(), value });
        return value;
      })
      .finally(() => {
        if (ttlInflight.get(key) === started) ttlInflight.delete(key);
      });
    refresh = started;
    ttlInflight.set(key, started);
  }
  // Stale-while-revalidate: serve a stale value instantly and refresh in the background,
  // so an upstream that's slow only when cold (e.g. Overseerr after idle) never blocks the
  // snapshot. Only a true cold miss (no prior value) awaits the fetch. On error the stale
  // value is kept and retried next poll (a cold miss rejects → caller's safe() → null).
  if (hit && stale) {
    void refresh.catch(() => {});
    return hit.value as T;
  }
  return refresh;
}

/** What is cached under `key` and not older than `ttlMs`, without reading anything. */
export function peekCached<T>(key: string, ttlMs: number): T | undefined {
  const hit = ttlCache.get(key);
  return hit && Date.now() - hit.at < ttlMs ? (hit.value as T) : undefined;
}

/** Forget `key`, and whatever a read already under way brings back for it: the next read asks again. */
export function bustCache(key: string): void {
  ttlCache.delete(key);
  ttlInflight.delete(key);
}

/** The same for every key that starts with `prefix`. */
export function bustCachePrefix(prefix: string): void {
  for (const key of [...ttlCache.keys(), ...ttlInflight.keys()]) if (key.startsWith(prefix)) bustCache(key);
}

/** Drop every cached TTL entry. Tests use this between cases; do not call from request paths. */
export function clearTtlCache(): void {
  ttlCache.clear();
  ttlInflight.clear();
}
