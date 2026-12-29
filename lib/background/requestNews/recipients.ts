// ============================================================
// AERIE — job `requests`, step 2: who gets which message (server-only)
// Ids of portal users. notify() checks their levels once more.
// ============================================================
import "server-only";
import { byEpisode, type RequestMemo } from "@/lib/background/requestNews/compare";
import type { People } from "@/lib/background/requestNews/people";
import { atLeast } from "@/lib/auth/sections";
import { titleHref } from "@/lib/media/titleHref";
import type { NotificationKind } from "@/lib/notifications/kinds";

export interface Decided {
  decision: "approved" | "declined";
  reason: string | null;
  byUserId: string;
}

/** A new request that needs an OK: everyone who can give it, but not who asked. */
export function approvers(memo: RequestMemo, people: People): string[] {
  const asked = new Set(people.maybe(memo.by));
  return people.all.filter((u) => atLeast(u.levels, "approvals", "write") && !asked.has(u.id)).map((u) => u.id);
}

/**
 * Who asked, or nobody when it was their own decision. Aerie's record says who decided there; for
 * one made in Overseerr it is the request's `modifiedBy` (decisions from Aerie carry the API key's).
 */
export function asker(memo: RequestMemo, people: People, decided: Decided | undefined, modifiedBy?: number): string | undefined {
  const user = people.of(memo.by);
  if (!user) return undefined;
  if (memo.standing === "pending") return undefined;
  const own = decided?.decision === memo.standing ? decided.byUserId === user.id : modifiedBy !== undefined && modifiedBy === memo.by;
  return own ? undefined : user.id;
}

/** Whether this request is one to tell about new episodes of `season`. */
export function covers(memo: RequestMemo, season: number): boolean {
  if (!byEpisode(memo) || memo.standing !== "approved") return false;
  return memo.seasons.length === 0 ? season > 0 : memo.seasons.includes(season);
}

export interface SeasonRecipient {
  userId: string;
  kinds: NotificationKind[];
  /** How many of the episodes are news to this person. */
  count: number;
}

/**
 * Everyone due news of one season, each once: who asked, and who follows the series (never of
 * specials). Each hears of what arrived since they asked or started to follow.
 */
export function seasonRecipients(
  show: { requests: RequestMemo[]; followers: ReadonlyMap<string, number> },
  season: number,
  held: { episodes: number[]; added?: Record<number, number> },
  people: People,
): SeasonRecipient[] {
  const asked = new Map<string, number>();
  for (const memo of show.requests) {
    const user = covers(memo, season) ? people.of(memo.by) : undefined;
    if (user) asked.set(user.id, Math.min(memo.created, asked.get(user.id) ?? Infinity));
  }
  const followers = season > 0 ? show.followers : new Map<string, number>();
  return [...new Set([...asked.keys(), ...followers.keys()])].flatMap((userId) => {
    const own = asked.get(userId);
    const followed = followers.get(userId);
    const from = Math.min(own ?? Infinity, followed ?? Infinity);
    const count = held.episodes.filter((n) => {
      const added = held.added?.[n];
      // Held from before arrival times were kept: only for who asked.
      return added === undefined ? own !== undefined : added >= from;
    }).length;
    const kinds: NotificationKind[] = [...(own !== undefined ? ["requests" as const] : []), ...(followed !== undefined ? ["follows" as const] : [])];
    return count > 0 ? [{ userId, kinds, count }] : [];
  });
}

export const REQUESTS_PAGE = "/requests?view=yours";

/** A ready title's page; the person's own requests when there is none, or none they may open. */
export function readyUrl(memo: Pick<RequestMemo, "type" | "tmdbId" | "tvdbId">, userId: string, people: People): string {
  const user = people.byId.get(userId);
  const href = titleHref({ kind: memo.type === "tv" ? "series" : "movie", tmdbId: memo.tmdbId, tvdbId: memo.tvdbId });
  return user && atLeast(user.levels, "library", "read") && href ? href : REQUESTS_PAGE;
}
