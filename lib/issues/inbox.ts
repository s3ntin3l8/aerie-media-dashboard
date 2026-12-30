// ============================================================
// AERIE — the reports to deal with (server-only)
// For people with `approvals` read; the route checks that. Open
// ones, and those closed in the last week so they can be opened
// again. Each one is read on its own for its texts.
// ============================================================
import "server-only";
import { neutralArtwork } from "@/lib/data/redact";
import { logText } from "@/lib/logText";
import { getServiceSecret } from "@/lib/integrations/registry";
import { cached } from "@/lib/integrations/clients/cache";
import {
  ISSUE_RESOLVED,
  isGoneIssue,
  overseerrIssue,
  overseerrIssuePage,
  overseerrIssueTitleCached,
  type OverseerrIssue,
} from "@/lib/integrations/clients/overseerr-issues";
import { findingOf, reportedFile } from "@/lib/issues/facts";
import { answerMarks } from "@/lib/issues/marks";
import { replacements } from "@/lib/issues/replaceState";
import { problemOfIssueType, type InboxReport, type InboxReports, type Replacement } from "@/lib/issues/types";
import type { AppUser } from "@/lib/types";

const OPEN_SHOWN = 30;
const CLOSED_SHOWN = 5;
const CLOSED_FOR_MS = 7 * 86_400_000;
const DETAIL_TTL = 60_000;

/** The same key as the reporter's own list (./reports.ts), so one bust serves both. */
const detailOf = (issue: Pick<OverseerrIssue, "id" | "status" | "updatedAt">) =>
  cached(`overseerr:issue:${issue.id}:${issue.status}:${issue.updatedAt}`, DETAIL_TTL, () => overseerrIssue(issue.id));

async function inboxReport(issue: OverseerrIssue, user: AppUser, sent: { by: string; message: string }[]): Promise<InboxReport> {
  const [detail, known] = await Promise.all([
    detailOf(issue),
    issue.tmdbId ? overseerrIssueTitleCached(issue.tmdbId, issue.kind).catch(() => null) : null,
  ]);
  const tvdbId = detail.kind === "series" ? (detail.tvdbId ?? known?.tvdbId) : undefined;
  const file = await reportedFile({ kind: detail.kind === "series" ? "series" : "movie", tmdbId: detail.tmdbId, tvdbId, season: detail.season, episode: detail.episode });
  const type = problemOfIssueType(detail.type).type;
  const [first, ...rest] = detail.comments;
  const who = (c: (typeof rest)[number]) => {
    const mine = sent.find((m) => m.message === c.message);
    if (mine) return mine.by === user.id ? ("you" as const) : ("answer" as const);
    return c.authorId === detail.authorId ? ("reporter" as const) : ("answer" as const);
  };
  return {
    id: detail.id,
    title: known?.title || file.title || (detail.kind === "series" ? "A series" : "A movie"),
    kind: detail.kind,
    year: known?.year,
    art: known?.posterPath ? `/api/artwork?svc=overseerr&ref=${encodeURIComponent(known.posterPath)}` : undefined,
    tmdbId: detail.tmdbId,
    tvdbId,
    type,
    state: detail.status === ISSUE_RESOLVED ? "resolved" : "open",
    ...(detail.season ? { season: detail.season, episode: detail.episode || undefined } : {}),
    sentAt: detail.createdAt,
    reporterName: detail.authorName || "Someone",
    note: first?.message ?? "",
    answers: rest.map((c) => ({ who: who(c), message: c.message, at: c.createdAt })),
    finding: findingOf(type, file),
    facts: file.facts,
  };
}

/** `wanted`: a report a link names, listed also when it was closed long ago. */
export async function getInboxReports(user: AppUser, wanted?: number): Promise<InboxReports> {
  if ((await getServiceSecret("overseerr")) == null) return { reports: [], ok: true };
  try {
    const [open, closed] = await Promise.all([
      overseerrIssuePage({ filter: "open", sort: "added", take: OPEN_SHOWN }),
      overseerrIssuePage({ filter: "resolved", sort: "modified", take: CLOSED_SHOWN }),
    ]);
    const recent = closed.filter((i) => Date.now() - Date.parse(i.updatedAt ?? "") < CLOSED_FOR_MS);
    const listed = [...open, ...recent];
    if (wanted && !listed.some((i) => i.id === wanted)) {
      try {
        listed.push(await overseerrIssue(wanted));
      } catch (e) {
        if (!isGoneIssue(e)) console.warn(`[reports] ${wanted} not read: ${logText(e)}`);
      }
    }
    const sent = new Map<number, { by: string; message: string }[]>();
    for (const [key, mark] of await answerMarks().catch(() => new Map<string, { by: string; message: string }>())) {
      const id = Number(key.split(":")[1]);
      sent.set(id, [...(sent.get(id) ?? []), mark]);
    }
    const read = await Promise.allSettled(listed.map((i) => inboxReport(i, user, sent.get(i.id) ?? [])));
    const failed = read.filter((r) => r.status === "rejected");
    if (failed.length > 0) {
      if (failed.length === read.length) throw failed[0].reason;
      console.warn(`[reports] ${failed.length} not read: ${logText(failed[0].reason)}`);
    }
    const reports = read.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    // How the chosen releases are doing; without it the reports are still worth showing.
    const stillOpen = reports.filter((r) => r.state === "open").map((r) => r.id);
    const waiting = await replacements(user, stillOpen).catch((e) => {
      console.warn(`[reports] downloads not read: ${logText(e)}`);
      return new Map<number, Replacement>();
    });
    for (const r of reports) if (waiting.has(r.id)) r.replacement = waiting.get(r.id);
    // Covers are addressed by their service's id, which not everyone may see.
    return { reports: user.role === "admin" ? reports : neutralArtwork(reports), ok: true };
  } catch (e) {
    console.warn(`[reports] inbox not read: ${logText(e)}`);
    return { reports: [], ok: false };
  }
}
