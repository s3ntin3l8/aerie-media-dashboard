// ============================================================
// AERIE — Overseerr's problem reports (server-only)
// Read with the API key, which sees everyone's: whoever shows a
// report must check whose it is (lib/issues/reports.ts). Only
// creating one is done as a person (X-API-User).
// ============================================================
import "server-only";
import { serviceClient } from "../serviceClient";
import { IntegrationError } from "../http";
import { cached } from "./cache";
import type { MediaKind } from "@/lib/types";

const TIMEOUT_MS = 8_000;
const PAGE = 100;
const MAX_PAGES = 50;
const TITLE_TTL = 60 * 60 * 1000;

/** Overseerr's IssueStatus. */
export const ISSUE_OPEN = 1;
export const ISSUE_RESOLVED = 2;

export interface OverseerrIssue {
  id: number;
  /** 1 video, 2 audio, 3 subtitles, 4 other */
  type: number;
  status: number;
  /** Overseerr's own media id. */
  mediaId?: number;
  tmdbId?: number;
  tvdbId?: number;
  kind: MediaKind;
  authorId?: number;
  authorName?: string;
  createdAt?: string;
  updatedAt?: string;
  /** 0 for a movie. */
  season: number;
  episode: number;
}

export interface OverseerrComment {
  id: number;
  message: string;
  authorId?: number;
  authorName?: string;
  createdAt?: string;
}

export interface OverseerrIssueDetail extends OverseerrIssue {
  /** Oldest first: the first one is the report's own text. */
  comments: OverseerrComment[];
}

interface RawUser {
  id?: number;
  displayName?: string;
  plexUsername?: string;
}

interface RawIssue {
  id: number;
  issueType?: number;
  status?: number;
  problemSeason?: number;
  problemEpisode?: number;
  createdAt?: string;
  updatedAt?: string;
  createdBy?: RawUser;
  media?: { id?: number; tmdbId?: number; tvdbId?: number; mediaType?: string };
  comments?: { id: number; message?: string; createdAt?: string; user?: RawUser }[];
}

const nameOf = (u: RawUser | undefined) => u?.displayName || u?.plexUsername;

const issueOf = (r: RawIssue): OverseerrIssue => ({
  id: r.id,
  type: r.issueType ?? 4,
  status: r.status ?? ISSUE_OPEN,
  mediaId: r.media?.id,
  tmdbId: r.media?.tmdbId,
  tvdbId: r.media?.tvdbId || undefined,
  kind: r.media?.mediaType === "tv" ? "series" : "movie",
  authorId: r.createdBy?.id,
  authorName: nameOf(r.createdBy),
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
  season: r.problemSeason ?? 0,
  episode: r.problemEpisode ?? 0,
});

/** Reports, newest first; with `createdBy` only that account's. Every page or an error. */
export async function overseerrIssueList(options: { filter?: "open" | "resolved" | "all"; createdBy?: number } = {}): Promise<OverseerrIssue[]> {
  const { baseUrl, apiKey, json } = await serviceClient("overseerr");
  const { filter = "all", createdBy } = options;
  const by = createdBy == null ? "" : `&createdBy=${createdBy}`;
  const all: OverseerrIssue[] = [];
  let skip = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const data = await json<{ pageInfo?: { results?: number }; results?: RawIssue[] }>(
      `${baseUrl}/api/v1/issue?take=${PAGE}&skip=${skip}&filter=${filter}&sort=added${by}`,
      { service: "overseerr", headers: { "X-Api-Key": apiKey }, timeoutMs: TIMEOUT_MS },
    );
    const results = data?.results;
    if (!Array.isArray(results)) throw new IntegrationError("overseerr", "issue list has no results");
    all.push(...results.map(issueOf));
    skip += results.length;
    const total = data.pageInfo?.results;
    // Checked here too: an Overseerr that ignores `createdBy` answers with everyone's.
    if (results.length === 0 || (total != null && skip >= total)) return createdBy == null ? all : all.filter((i) => i.authorId === createdBy);
  }
  throw new IntegrationError("overseerr", "issue list did not end");
}

export async function overseerrIssue(id: number): Promise<OverseerrIssueDetail> {
  const { baseUrl, apiKey, json } = await serviceClient("overseerr");
  const r = await json<RawIssue>(`${baseUrl}/api/v1/issue/${id}`, { service: "overseerr", headers: { "X-Api-Key": apiKey }, timeoutMs: TIMEOUT_MS });
  const comments = (r.comments ?? [])
    .map((c) => ({ id: c.id, message: c.message ?? "", authorId: c.user?.id, authorName: nameOf(c.user), createdAt: c.createdAt }))
    .sort((a, b) => a.id - b.id);
  return { ...issueOf(r), comments };
}

/** A report made as `userId`, so it is theirs and their permission applies. */
export async function overseerrCreateIssue(input: {
  userId: number;
  mediaId: number;
  type: number;
  message: string;
  season: number;
  episode: number;
}): Promise<number> {
  // An empty header would be ignored by Overseerr, which then reports as the administrator.
  if (!Number.isInteger(input.userId) || input.userId <= 0) throw new IntegrationError("overseerr", "no account to report as");
  const { baseUrl, apiKey, json } = await serviceClient("overseerr");
  const res = await json<{ id?: number }>(`${baseUrl}/api/v1/issue`, {
    service: "overseerr",
    method: "POST",
    headers: { "X-Api-Key": apiKey, "X-API-User": String(input.userId), "Content-Type": "application/json" },
    body: { issueType: input.type, message: input.message, mediaId: input.mediaId, problemSeason: input.season, problemEpisode: input.episode },
  });
  if (typeof res?.id !== "number") throw new IntegrationError("overseerr", "Overseerr created no issue");
  return res.id;
}

export interface OverseerrIssueTitle {
  title: string;
  year?: number;
  posterPath?: string;
  /** Overseerr's media id; missing while it has no record of the title. */
  mediaId?: number;
  tvdbId?: number;
  /** Regular seasons with their episode counts; empty for a movie. */
  seasons: { season: number; episodes: number }[];
}

/** What reporting needs to know of a title; null when Overseerr has no such title. */
export async function overseerrIssueTitle(tmdbId: number, kind: MediaKind): Promise<OverseerrIssueTitle | null> {
  const { baseUrl, apiKey, json } = await serviceClient("overseerr");
  try {
    const r = await json<{
      title?: string;
      name?: string;
      releaseDate?: string;
      firstAirDate?: string;
      posterPath?: string;
      seasons?: { seasonNumber: number; episodeCount?: number }[];
      externalIds?: { tvdbId?: number };
      mediaInfo?: { id?: number; tvdbId?: number };
    }>(`${baseUrl}/api/v1/${kind === "series" ? "tv" : "movie"}/${tmdbId}`, {
      service: "overseerr",
      headers: { "X-Api-Key": apiKey },
      timeoutMs: TIMEOUT_MS,
    });
    const date = r.releaseDate || r.firstAirDate;
    return {
      title: r.title || r.name || "",
      year: date ? Number(date.slice(0, 4)) : undefined,
      posterPath: r.posterPath || undefined,
      mediaId: r.mediaInfo?.id,
      tvdbId: r.externalIds?.tvdbId || r.mediaInfo?.tvdbId || undefined,
      seasons:
        kind === "series"
          ? (r.seasons ?? []).filter((s) => s.seasonNumber > 0 && (s.episodeCount ?? 0) > 0).map((s) => ({ season: s.seasonNumber, episodes: s.episodeCount! }))
          : [],
    };
  } catch (e) {
    if (e instanceof IntegrationError && e.status === 404) return null;
    throw e;
  }
}

/** The same, kept for an hour: for the names and covers in a list of reports. */
export const overseerrIssueTitleCached = (tmdbId: number, kind: MediaKind) =>
  cached(`overseerr:issuetitle:${kind}:${tmdbId}`, TITLE_TTL, () => overseerrIssueTitle(tmdbId, kind));
