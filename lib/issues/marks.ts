// ============================================================
// AERIE — who answered or closed a report through Aerie (server-only)
// Overseerr may show the API key's owner as author, so the job that
// sends messages can't know from the author alone. Written before the
// call, so the job never sees a change without knowing whose it is.
// ============================================================
import "server-only";
import { jobState } from "@/lib/background/state";

/** A close that hasn't shown up after this long didn't happen. */
export const PENDING_MS = 2 * 60_000;

export interface AnswerMark {
  by: string;
  message: string;
  at: number;
}

export interface StateMark {
  by: string;
  to: "open" | "resolved";
  at: number;
}

export const marks = (signal?: AbortSignal) => jobState("reports", signal);

export const answerKey = (issueId: number, at: number) => `a:${issueId}:${at}`;
export const stateKey = (issueId: number) => `s:${issueId}`;

/** The answers sent through Aerie for one report, or for all of them. */
export const answerMarks = (issueId?: number) => marks().entries<AnswerMark>(issueId === undefined ? "a:" : `a:${issueId}:`);
