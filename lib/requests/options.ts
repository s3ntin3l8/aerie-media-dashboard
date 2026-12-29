// ============================================================
// AERIE — what can be asked for right now (server-only)
// Read fresh for the dialog and again before anything is sent.
// Both reads throw: a failed one is never "no limit" or "nothing here".
// ============================================================
import "server-only";
import { bustCache, overseerrUserQuota } from "@/lib/integrations/clients";
import { overseerrTitle, type OverseerrTitle } from "@/lib/integrations/clients/overseerr-title";
import type { Blocked, RequestQuota, RequestTitle, SeasonOption } from "@/lib/requests/dialog";
import type { MediaKind } from "@/lib/types";

/** The request being changed: its own seasons don't count as asked for, nor against the limit. */
export interface OwnRequest {
  id: number;
  seasons: number[];
  createdAt?: string;
}

function movieBlocked(t: OverseerrTitle, own?: OwnRequest): Blocked | undefined {
  if (t.mediaStatus === 4 || t.mediaStatus === 5) return "here";
  if (own) return undefined;
  return t.mediaStatus === 2 || t.mediaStatus === 3 || t.requests.length > 0 ? "requested" : undefined;
}

function seasonBlocked(t: OverseerrTitle, n: number, own?: OwnRequest): Blocked | undefined {
  const status = t.seasonStatus.get(n);
  if (status === 5 || (t.mediaStatus === 5 && t.seasonStatus.size === 0 && n > 0)) return "here";
  if (status === 4) return "partly";
  if (t.requests.some((r) => r.id !== own?.id && r.seasons.includes(n))) return "requested";
  if (own?.seasons.includes(n)) return undefined;
  return status === 2 || status === 3 ? "requested" : undefined;
}

export async function readTitle(tmdbId: number, kind: MediaKind, own?: OwnRequest): Promise<RequestTitle> {
  const t = await overseerrTitle(tmdbId, kind);
  const base = { title: t.title, year: t.year };
  if (kind === "movie") return { ...base, blocked: movieBlocked(t, own), seasons: [] };
  const seasons: SeasonOption[] = [...t.seasons]
    // Specials (0) go last.
    .sort((a, b) => (a.seasonNumber || Infinity) - (b.seasonNumber || Infinity))
    .map((s) => ({ number: s.seasonNumber, episodes: s.episodeCount ?? 0, blocked: seasonBlocked(t, s.seasonNumber, own) }));
  if (seasons.length === 0) throw new Error(`overseerr: no seasons for series ${tmdbId}`);
  return { ...base, seasons };
}

/** The person's limit for this kind, null when they have none. */
export async function readQuota(overseerrUserId: number, kind: MediaKind, own?: OwnRequest): Promise<RequestQuota | null> {
  bustCache(`overseerr:quota:${overseerrUserId}`);
  const quotas = await overseerrUserQuota(overseerrUserId);
  const q = kind === "series" ? quotas.tv : quotas.movie;
  if (q.limit == null) return null;
  const left = Math.max(0, q.limit - q.used);
  const base = { limit: q.limit, used: q.used, days: q.days };
  if (!own) return { ...base, left: q.restricted ? 0 : left };
  // Overseerr counts the seasons of requests made within the period (all of them without one).
  const counted = !q.days || (!!own.createdAt && Date.now() - Date.parse(own.createdAt) < q.days * 86_400_000);
  // Counted ones can be given up for others; older ones can only be kept, and cost nothing.
  return counted ? { ...base, left: left + own.seasons.length } : { ...base, left, free: own.seasons };
}
