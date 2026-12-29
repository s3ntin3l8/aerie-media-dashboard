// ============================================================
// AERIE — job `requests`, step 2: who gets which message (server-only)
// Ids of portal users. notify() checks their levels once more.
// ============================================================
import "server-only";
import { byEpisode, type RequestMemo } from "@/lib/background/requestNews/compare";
import type { People } from "@/lib/background/requestNews/people";
import { atLeast } from "@/lib/auth/sections";
import { titleHref } from "@/lib/media/titleHref";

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

/** Everyone due news of one season, each once. */
export function episodeRecipients(requests: RequestMemo[], season: number, people: People): Set<string> {
  const ids = new Set<string>();
  for (const memo of requests) {
    const user = covers(memo, season) ? people.of(memo.by) : undefined;
    if (user) ids.add(user.id);
  }
  return ids;
}

export const REQUESTS_PAGE = "/requests?view=yours";

/** A ready title's page; the person's own requests when there is none, or none they may open. */
export function readyUrl(memo: Pick<RequestMemo, "type" | "tmdbId" | "tvdbId">, userId: string, people: People): string {
  const user = people.byId.get(userId);
  const href = titleHref({ kind: memo.type === "tv" ? "series" : "movie", tmdbId: memo.tmdbId, tvdbId: memo.tvdbId });
  return user && atLeast(user.levels, "library", "read") && href ? href : REQUESTS_PAGE;
}
