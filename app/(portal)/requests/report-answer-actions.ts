"use server";
// ============================================================
// AERIE — answering and closing problem reports (server actions)
// Needs `approvals` write. The browser sends a report's number and
// the state it showed; the report is read fresh before anything is
// sent. Who did it is in the operation log.
// ============================================================
import { runOperation } from "@/lib/admin/operations";
import { resolveOverseerrUserId } from "@/lib/auth/overseerrAccount";
import { requireSection } from "@/lib/auth/permissions";
import { bustCache, bustCachePrefix } from "@/lib/integrations/clients/cache";
import { knownTitle } from "@/lib/integrations/clients/knownTitle";
import {
  ISSUE_RESOLVED,
  isGoneIssue,
  overseerrCommentIssue,
  overseerrIssue,
  overseerrSetIssueState,
  type OverseerrIssueDetail,
} from "@/lib/integrations/clients/overseerr-issues";
import { IntegrationError } from "@/lib/integrations/http";
import { getServiceSecret } from "@/lib/integrations/registry";
import { answerKey, answerMarks, marks, stateKey } from "@/lib/issues/marks";
import { oneAtATime } from "@/lib/issues/queue";
import { dropLink } from "@/lib/issues/replaceLink";
import { episodeText, MAX_ANSWER, type AnswerResult } from "@/lib/issues/types";
import { logText } from "@/lib/logText";
import type { AppUser } from "@/lib/types";

const NOT_ALLOWED = "You don't have permission to answer reports.";
const GONE: AnswerResult = { ok: false, changed: true, message: "This report no longer exists." };
const CLOSED: AnswerResult = { ok: false, changed: true, message: "Someone else has already closed this report." };
const REOPENED: AnswerResult = { ok: false, changed: true, message: "This report is already open again." };
const FAILED = "That didn’t work. Please try again.";
const NOT_CLOSED = "Your answer was sent, but the report couldn’t be closed. Try closing it again.";

export type ShownState = "open" | "resolved";

async function permitted(): Promise<AppUser | null> {
  try {
    return await requireSection("approvals", "write");
  } catch (e) {
    if (e instanceof Error && e.message === "forbidden") return null;
    throw e;
  }
}

/** So that the reporter, the list and the number in the navigation show it at once. */
function bust(id: number) {
  bustCache("overseerr:issues");
  bustCachePrefix(`overseerr:issue:${id}:`);
}

/** Upstream errors carry host names and status codes: logged here, only admins get them. */
function failure(user: AppUser, e: unknown, fallback: string): string {
  console.warn(`[reports] ${logText(e)}${e instanceof IntegrationError && e.detail ? ` (${logText(e.detail)})` : ""}`);
  return user.role === "admin" && e instanceof Error ? `${fallback} ${e.message}` : fallback;
}

/** A refusal (with a status) changed nothing; a timeout may have, so its mark stays. */
const refused = (e: unknown) => e instanceof IntegrationError && e.status !== undefined;

const stateOf = (issue: OverseerrIssueDetail): ShownState => (issue.status === ISSUE_RESOLVED ? "resolved" : "open");

interface Step {
  user: AppUser;
  issue: OverseerrIssueDetail;
  account: number | undefined;
}

/** Checks the person and the input, reads the report, and runs `step` on it. */
async function onReport(id: unknown, step: (s: Step) => Promise<AnswerResult>): Promise<AnswerResult> {
  const user = await permitted();
  if (!user) return { ok: false, message: NOT_ALLOWED };
  if (!Number.isInteger(id) || (id as number) <= 0) return { ok: false, message: "That report can’t be found." };
  const number = id as number;
  if ((await getServiceSecret("overseerr")) == null) return { ok: false, message: "Reports aren’t set up." };
  return oneAtATime(number, async () => {
    try {
      let issue: OverseerrIssueDetail;
      try {
        issue = await overseerrIssue(number);
      } catch (e) {
        if (!isGoneIssue(e)) throw e;
        bust(number);
        return GONE;
      }
      const found = await resolveOverseerrUserId(user);
      // An e-mail match standing in for an unread link could be someone else.
      return await step({ user, issue, account: found.failed ? undefined : found.id });
    } catch (e) {
      return { ok: false, message: failure(user, e, FAILED) };
    }
  });
}

/** The title and episode as the log names them, or the report's number when the title hasn't been read. */
function logTarget(issue: OverseerrIssueDetail): string {
  const title = knownTitle(issue.kind, issue.tmdbId);
  return title ? [title, episodeText(issue)].filter(Boolean).join(", ") : `report ${issue.id}`;
}

/** Sends the answer unless it is already there from this person (a retry, or a second tap). */
async function send({ user, issue, account }: Step, message: string): Promise<void> {
  const last = issue.comments.length > 1 ? issue.comments.at(-1) : undefined;
  if (last?.message === message) {
    const sent = [...(await answerMarks(issue.id)).values()];
    if (sent.some((m) => m.by === user.id && m.message === message)) return;
  }
  const at = Date.now();
  const key = answerKey(issue.id, at);
  await marks().set(key, { by: user.id, message, at });
  try {
    await runOperation({ action: "Answer report", serviceId: "overseerr", target: logTarget(issue), section: "approvals" }, () =>
      overseerrCommentIssue(issue.id, message, account),
    );
  } catch (e) {
    if (refused(e)) await marks().delete(key);
    throw e;
  } finally {
    bust(issue.id);
  }
}

async function setState({ user, issue, account }: Step, to: ShownState): Promise<void> {
  await marks().set(stateKey(issue.id), { by: user.id, to, at: Date.now() });
  try {
    const action = to === "resolved" ? "Close report" : "Reopen report";
    await runOperation({ action, serviceId: "overseerr", target: logTarget(issue), section: "approvals" }, () =>
      overseerrSetIssueState(issue.id, to, account),
    );
    // The report's download no longer matters. Never a reason to fail the close.
    if (to === "resolved") await dropLink(issue.id).catch((e) => console.warn(`[reports] link not removed: ${logText(e)}`));
  } catch (e) {
    if (refused(e)) await marks().delete(stateKey(issue.id));
    throw e;
  } finally {
    bust(issue.id);
  }
}

/** The trimmed answer, or why it can't be sent. */
function answerText(message: unknown): { text: string } | { refusal: string } {
  if (typeof message !== "string") return { refusal: "Please write an answer." };
  const text = message.trim();
  if (!text) return { refusal: "Please write an answer." };
  if (text.length > MAX_ANSWER) return { refusal: `Please keep the answer under ${MAX_ANSWER} characters.` };
  return { text };
}

export async function answerReport(id: number, message: string, shown: ShownState): Promise<AnswerResult> {
  const answer = answerText(message);
  return onReport(id, async (step) => {
    if ("refusal" in answer) return { ok: false, message: answer.refusal };
    if (shown === "open" && stateOf(step.issue) === "resolved") return CLOSED;
    await send(step, answer.text);
    return { ok: true, message: "Answer sent" };
  });
}

/** With a `message`, it is answered first and then closed. */
export async function closeReport(id: number, message?: string): Promise<AnswerResult> {
  const answer = message === undefined || message === "" ? null : answerText(message);
  return onReport(id, async (step) => {
    if (answer && "refusal" in answer) return { ok: false, message: answer.refusal };
    if (stateOf(step.issue) === "resolved") return CLOSED;
    if (!answer) {
      await setState(step, "resolved");
      return { ok: true, message: "Report closed" };
    }
    // The mark first: the messages wait for both halves.
    await marks().set(stateKey(step.issue.id), { by: step.user.id, to: "resolved", at: Date.now() });
    try {
      await send(step, answer.text);
    } catch (e) {
      await marks().delete(stateKey(step.issue.id));
      throw e;
    }
    try {
      await setState(step, "resolved");
    } catch (e) {
      return { ok: false, answered: true, changed: true, message: failure(step.user, e, NOT_CLOSED) };
    }
    return { ok: true, message: "Answered and closed" };
  });
}

export async function reopenReport(id: number): Promise<AnswerResult> {
  return onReport(id, async (step) => {
    if (stateOf(step.issue) === "open") return REOPENED;
    await setState(step, "open");
    return { ok: true, message: "Report opened again" };
  });
}
