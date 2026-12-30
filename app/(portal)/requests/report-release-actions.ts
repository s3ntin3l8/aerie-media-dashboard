"use server";
// ============================================================
// AERIE — choosing another release from a problem report
// Needs `approvals` write and `library` write. The report is read
// fresh, and the search has to be for what it is about.
// ============================================================
import { requireSection } from "@/lib/auth/permissions";
import { isGoneIssue, ISSUE_RESOLVED, overseerrIssue, overseerrIssueTitleCached } from "@/lib/integrations/clients/overseerr-issues";
import { getServiceSecret } from "@/lib/integrations/registry";
import { oneAtATime } from "@/lib/issues/queue";
import { releaseTarget } from "@/lib/issues/releaseTarget";
import { replaceRelease, type ReplaceResult } from "@/lib/issues/replace";
import { logText } from "@/lib/logText";
import type { AppUser } from "@/lib/types";

const NOT_ALLOWED = "You don't have permission to choose a release for a report.";

async function permitted(): Promise<AppUser | null> {
  try {
    await requireSection("approvals", "write");
    return await requireSection("library", "write");
  } catch (e) {
    if (e instanceof Error && e.message === "forbidden") return null;
    throw e;
  }
}

export async function replaceReportRelease(id: number, input: unknown): Promise<ReplaceResult> {
  const user = await permitted();
  if (!user) return { ok: false, message: NOT_ALLOWED };
  if (!Number.isInteger(id) || id <= 0) return { ok: false, message: "That report can’t be found." };
  if ((await getServiceSecret("overseerr")) == null) return { ok: false, message: "Reports aren’t set up." };
  return oneAtATime(id, async () => {
    try {
      const issue = await overseerrIssue(id);
      if (issue.status === ISSUE_RESOLVED) return { ok: false, message: "Someone else has already closed this report." };
      const kind = issue.kind === "series" ? "series" : "movie";
      // Overseerr doesn't always keep a series' TVDB id with the report.
      const tvdbId =
        kind === "series"
          ? (issue.tvdbId ?? (issue.tmdbId ? (await overseerrIssueTitleCached(issue.tmdbId, issue.kind))?.tvdbId : undefined))
          : undefined;
      const target = releaseTarget({ kind, tmdbId: issue.tmdbId, tvdbId, season: issue.season, episode: issue.episode });
      if (!target) return { ok: false, message: "This report doesn’t say which file to replace." };
      return await replaceRelease(user, id, target, input);
    } catch (e) {
      if (isGoneIssue(e)) return { ok: false, message: "This report no longer exists." };
      console.warn(`[reports] release not chosen: ${logText(e)}`);
      return { ok: false, message: "That didn’t work. Please try again." };
    }
  });
}
