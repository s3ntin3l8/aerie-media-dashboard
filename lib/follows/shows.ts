// ============================================================
// AERIE — the followed series, as the media server knows them (server-only)
// A follow has only the TVDB id. Sonarr (or a request) gives the TMDB
// id, Overseerr's media record the media server's key. The answer is
// remembered, and only so many are asked per run.
// ============================================================
import "server-only";
import type { RequestMemo } from "@/lib/background/requestNews/compare";
import { errorText } from "@/lib/background/scheduler";
import type { jobState } from "@/lib/background/state";
import { librarySeries } from "@/lib/follows/library";
import { allFollows } from "@/lib/follows/store";
import { serviceClient } from "@/lib/integrations/serviceClient";

export const KEYS_FOR_MS = 6 * 3_600_000;
/** A series that is new has no key yet. */
export const NO_KEYS_FOR_MS = 10 * 60_000;
export const LOOKUPS_PER_RUN = 20;

interface Keys {
  tmdbId?: number;
  plex?: string;
  jellyfin?: string;
  at: number;
}

export interface FollowedShow {
  tvdbId: number;
  tmdbId: number;
  plex?: string;
  jellyfin?: string;
  /** Since when each person follows. */
  followers: Map<string, number>;
}

async function mediaKeys(tmdbId: number): Promise<{ plex?: string; jellyfin?: string }> {
  const { baseUrl, apiKey, json } = await serviceClient("overseerr");
  const tv = await json<{ mediaInfo?: { ratingKey?: string; jellyfinMediaId?: string } }>(`${baseUrl}/api/v1/tv/${tmdbId}`, {
    service: "overseerr",
    headers: { "X-Api-Key": apiKey },
    timeoutMs: 8_000,
  });
  return { plex: tv.mediaInfo?.ratingKey || undefined, jellyfin: tv.mediaInfo?.jellyfinMediaId || undefined };
}

export async function followedShows(
  state: ReturnType<typeof jobState>,
  requests: RequestMemo[],
  signal: AbortSignal,
  now: number,
): Promise<FollowedShow[]> {
  const followers = new Map<number, Map<string, number>>();
  for (const f of await allFollows()) followers.set(f.tvdbId, (followers.get(f.tvdbId) ?? new Map()).set(f.userId, f.since));
  const known = await state.entries<Keys>("f:");
  for (const key of known.keys()) if (!followers.has(Number(key.slice(2)))) await state.delete(key);

  const stale = [...followers.keys()]
    .map((tvdbId) => ({ tvdbId, held: known.get(`f:${tvdbId}`) }))
    .filter(({ held }) => !held || now - held.at >= (held.plex || held.jellyfin ? KEYS_FOR_MS : NO_KEYS_FOR_MS))
    .sort((a, b) => (a.held?.at ?? 0) - (b.held?.at ?? 0))
    .slice(0, LOOKUPS_PER_RUN);

  let listed: Promise<Map<number, number>> | undefined;
  const fromLibrary = () =>
    (listed ??= librarySeries()
      .then((list) => new Map(list.flatMap((s) => (s.tmdbId ? [[s.tvdbId, s.tmdbId] as const] : []))))
      .catch(() => new Map()));

  for (const { tvdbId, held } of stale) {
    signal.throwIfAborted();
    const tmdbId = held?.tmdbId ?? requests.find((r) => r.type === "tv" && r.tvdbId === tvdbId)?.tmdbId ?? (await fromLibrary()).get(tvdbId);
    let next: Keys = { ...held, tmdbId, at: now };
    if (tmdbId) {
      try {
        // An answer replaces both keys: one it no longer gives is gone. A failed read keeps them.
        const found = await mediaKeys(tmdbId);
        next = { ...next, plex: found.plex, jellyfin: found.jellyfin };
      } catch (e) {
        signal.throwIfAborted();
        console.warn(`[background] "requests": followed series ${tvdbId} not found: ${errorText(e)}`);
      }
    }
    await state.set(`f:${tvdbId}`, next);
    known.set(`f:${tvdbId}`, next);
  }

  return [...followers].flatMap(([tvdbId, people]) => {
    const held = known.get(`f:${tvdbId}`);
    return held?.tmdbId ? [{ tvdbId, tmdbId: held.tmdbId, plex: held.plex, jellyfin: held.jellyfin, followers: people }] : [];
  });
}
