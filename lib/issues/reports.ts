// ============================================================
// AERIE — one person's own problem reports (server-only)
// Whose they are comes from the session, never from the caller,
// and every report is checked against that account.
// ============================================================
import "server-only";
import { resolveOverseerrUserId } from "@/lib/auth/overseerrAccount";
import { neutralArtwork } from "@/lib/data/redact";
import { getServiceSecret } from "@/lib/integrations/registry";
import {
  ISSUE_RESOLVED,
  overseerrIssue,
  overseerrIssueList,
  overseerrIssueTitleCached,
  type OverseerrIssue,
} from "@/lib/integrations/clients/overseerr-issues";
import { problemOfIssueType, type MyReports, type ProblemReport } from "@/lib/issues/types";
import type { AppUser } from "@/lib/types";

/** Newest reports shown; each one is read on its own for its answers. */
const SHOWN = 20;

/** One report with its texts and title, or null when it isn't `accountId`'s. */
async function reportOf(issue: OverseerrIssue, accountId: number): Promise<ProblemReport | null> {
  const [detail, title] = await Promise.all([
    overseerrIssue(issue.id),
    // Without its title a report is still worth showing.
    issue.tmdbId ? overseerrIssueTitleCached(issue.tmdbId, issue.kind).catch(() => null) : null,
  ]);
  if (detail.authorId !== accountId) return null;
  const [first, ...rest] = detail.comments;
  return {
    id: detail.id,
    title: title?.title || (detail.kind === "series" ? "A series" : "A movie"),
    kind: detail.kind,
    year: title?.year,
    art: title?.posterPath ? `/api/artwork?svc=overseerr&ref=${encodeURIComponent(title.posterPath)}` : undefined,
    tmdbId: detail.tmdbId,
    tvdbId: detail.kind === "series" ? (detail.tvdbId ?? title?.tvdbId) : undefined,
    type: problemOfIssueType(detail.type).type,
    state: detail.status === ISSUE_RESOLVED ? "resolved" : "open",
    ...(detail.season ? { season: detail.season, episode: detail.episode || undefined } : {}),
    sentAt: detail.createdAt,
    note: first?.message ?? "",
    answers: rest.map((c) => ({ who: c.authorId === accountId ? ("you" as const) : ("answer" as const), message: c.message, at: c.createdAt })),
  };
}

/** The reports of these issues that are `accountId`'s, as this person may get them. */
export async function reportsFor(user: AppUser, accountId: number, issues: OverseerrIssue[]): Promise<ProblemReport[]> {
  const own = issues.filter((i) => i.authorId === accountId);
  const reports = (await Promise.all(own.map((i) => reportOf(i, accountId)))).filter((r): r is ProblemReport => r !== null);
  // Covers are addressed by their service's id, which not everyone may see.
  return user.role === "admin" ? reports : neutralArtwork(reports);
}

export async function getMyReports(user: AppUser): Promise<MyReports> {
  const empty: MyReports = { reports: [], ok: true, linked: true };
  if ((await getServiceSecret("overseerr")) == null) return empty;
  const account = await resolveOverseerrUserId(user);
  // A failed lookup could leave an e-mail match standing in for a link to someone else.
  if (account.failed) return { ...empty, ok: false };
  if (!account.id) return { ...empty, linked: false };
  try {
    const issues = await overseerrIssueList({ createdBy: account.id });
    return { ...empty, reports: await reportsFor(user, account.id, issues.slice(0, SHOWN)) };
  } catch (e) {
    console.warn(`[reports] not read: ${e instanceof Error ? e.message : String(e)}`);
    return { ...empty, ok: false };
  }
}
