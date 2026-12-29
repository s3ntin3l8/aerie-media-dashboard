"use server";
// ============================================================
// AERIE — reporting a problem with a title (server actions)
// Needs `requests` write. A report is made as the person's own
// request account and never as the API key's: it would carry
// someone else's name. The browser names a title; everything
// else is read here.
// ============================================================
import { runOperation } from "@/lib/admin/operations";
import { resolveOverseerrUserId } from "@/lib/auth/overseerrAccount";
import { requireSection } from "@/lib/auth/permissions";
import { bustCache } from "@/lib/integrations/clients/cache";
import {
  overseerrCreateIssue,
  overseerrIssueList,
  overseerrIssueTitle,
  type OverseerrIssueTitle,
} from "@/lib/integrations/clients/overseerr-issues";
import { IntegrationError } from "@/lib/integrations/http";
import { getServiceSecret } from "@/lib/integrations/registry";
import { reportsFor } from "@/lib/issues/reports";
import { episodeText, MAX_NOTE, NO_REPORT_ACCOUNT, problemOf, type ReportInput, type ReportOptions, type ReportResult, type ReportSubject } from "@/lib/issues/types";
import { logText } from "@/lib/logText";
import { getSeriesTitle } from "@/lib/media/title";
import type { AppUser } from "@/lib/types";

const NOT_ALLOWED = "You don't have permission to report problems.";
const NOT_SET_UP = "Reports aren’t set up.";
const ACCOUNT_UNCHECKED = "Your request account could not be checked. Please try again.";
const UNKNOWN_TITLE = "This title can’t be reported yet. Please ask the administrator.";
const REFUSED = "Your account isn't allowed to report problems in the request system. Please ask the administrator.";
const NOT_SENT = "The report could not be sent. Please try again.";
const ALREADY = "You have already reported this. It is still open.";

async function permitted(): Promise<AppUser | null> {
  try {
    return await requireSection("requests", "write");
  } catch (e) {
    if (e instanceof Error && e.message === "forbidden") return null;
    throw e;
  }
}

type Found =
  | { ok: true; accountId: number; tmdbId: number; title: OverseerrIssueTitle & { mediaId: number } }
  | { ok: false; unlinked?: boolean; message: string };

const positive = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0;

/** The person's account and the title as Overseerr knows it, or why there is nothing to report. */
async function find(user: AppUser, subject: ReportSubject): Promise<Found> {
  if ((await getServiceSecret("overseerr")) == null) return { ok: false, message: NOT_SET_UP };
  const { kind } = subject ?? {};
  if (kind !== "movie" && kind !== "series") return { ok: false, message: UNKNOWN_TITLE };
  const account = await resolveOverseerrUserId(user);
  if (account.failed) return { ok: false, message: ACCOUNT_UNCHECKED };
  if (!account.id) return { ok: false, unlinked: true, message: NO_REPORT_ACCOUNT };
  // A stream of a series only knows its TVDB id.
  let tmdbId = positive(subject.tmdbId) ? subject.tmdbId : undefined;
  if (!tmdbId && kind === "series" && positive(subject.tvdbId)) tmdbId = (await getSeriesTitle(subject.tvdbId))?.tmdbId;
  if (!tmdbId) return { ok: false, message: UNKNOWN_TITLE };
  const title = await overseerrIssueTitle(tmdbId, kind);
  if (!title?.mediaId) return { ok: false, message: UNKNOWN_TITLE };
  return { ok: true, accountId: account.id, tmdbId, title: { ...title, mediaId: title.mediaId } };
}

/** The person's open reports about this title. Never cached: a second report is refused by it. */
async function openReports(accountId: number, mediaId: number) {
  const all = await overseerrIssueList({ filter: "open", createdBy: accountId });
  return all.filter((i) => i.mediaId === mediaId);
}

/** What the dialog shows: the seasons to choose from and what the person has open. */
export async function getReportOptions(subject: ReportSubject): Promise<ReportOptions> {
  const user = await permitted();
  if (!user) return { status: "failed", message: NOT_ALLOWED };
  try {
    const found = await find(user, subject);
    if (!found.ok) return found.unlinked ? { status: "no-account" } : { status: "failed", message: found.message };
    const open = await reportsFor(user, found.accountId, await openReports(found.accountId, found.title.mediaId));
    return { status: "ready", seasons: found.title.seasons, open };
  } catch (e) {
    console.warn(`[reports] options: ${logText(e)}`);
    return { status: "failed", message: "That couldn’t be checked right now. Please try again." };
  }
}

// One person's reports of one title are checked and sent one at a time, so two at once make one.
// Within this process only: Aerie runs as one.
const queues = new Map<string, Promise<unknown>>();
function oneAtATime<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const next = (queues.get(key) ?? Promise.resolve()).then(fn, fn);
  const tail = next.catch(() => {}).finally(() => {
    if (queues.get(key) === tail) queues.delete(key);
  });
  queues.set(key, tail);
  return next;
}

export async function reportProblem(input: ReportInput): Promise<ReportResult> {
  const user = await permitted();
  if (!user) return { ok: false, message: NOT_ALLOWED };
  const problem = problemOf(input?.type);
  if (!problem) return { ok: false, message: "Please choose what is wrong." };
  if (typeof input.note !== "string" && input.note != null) return { ok: false, message: NOT_SENT };
  const note = (input.note ?? "").trim();
  if (note.length > MAX_NOTE) return { ok: false, message: `Please keep the note under ${MAX_NOTE} characters.` };
  try {
    const found = await find(user, input);
    if (!found.ok) return { ok: false, message: found.message };
    const { accountId, title } = found;
    let season = 0;
    let episode = 0;
    if (input.kind === "series") {
      const chosen = title.seasons.find((s) => s.season === input.season);
      if (!chosen || !positive(input.episode) || input.episode > chosen.episodes) return { ok: false, message: "Please choose a season and an episode." };
      season = chosen.season;
      episode = input.episode;
    }
    return await oneAtATime(`${accountId}:${title.mediaId}`, async (): Promise<ReportResult> => {
      const same = (await openReports(accountId, title.mediaId)).filter((i) => i.season === season && i.episode === episode);
      if (same.length > 0) {
        const [report] = await reportsFor(user, accountId, same.slice(0, 1));
        return { ok: false, message: ALREADY, report };
      }
      const where = episodeText({ season, episode });
      await runOperation({ action: "Report problem", serviceId: "overseerr", target: [title.title, where].filter(Boolean).join(", "), section: "requests" }, () =>
        overseerrCreateIssue({ userId: accountId, mediaId: title.mediaId, type: problem.issueType, message: note || problem.message, season, episode }),
      );
      bustCache("overseerr:issues");
      return { ok: true, message: "Sent. You can follow it on your Requests page." };
    });
  } catch (e) {
    // Upstream errors carry host names and status codes: logged here, only admins get them.
    console.warn(`[reports] not sent: ${logText(e)}${e instanceof IntegrationError && e.detail ? ` (${logText(e.detail)})` : ""}`);
    if (e instanceof IntegrationError && e.status === 403) return { ok: false, message: REFUSED };
    return { ok: false, message: user.role === "admin" && e instanceof Error ? e.message : NOT_SENT };
  }
}
