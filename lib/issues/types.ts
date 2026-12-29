// ============================================================
// AERIE — problem reports: types and words (client-safe)
// Friends read these, so they name no service, host or error.
// ============================================================
import type { MediaKind } from "@/lib/types";

export const MAX_NOTE = 500;

export const NO_REPORT_ACCOUNT = "No request account is linked to you, so a problem can’t be reported yet. Ask the administrator to link it.";

export type ProblemType = "sound" | "subtitles" | "picture" | "other";

/** In the order the dialog offers them. `issueType` is Overseerr's number; `message` stands in for an empty note. */
export const PROBLEMS: { type: ProblemType; label: string; hint: string; icon: string; issueType: number; message: string }[] = [
  { type: "sound", label: "Sound or language", hint: "Wrong language, no sound", icon: "volume_up", issueType: 2, message: "The sound or language is wrong." },
  { type: "subtitles", label: "Subtitles", hint: "Missing or out of sync", icon: "subtitles", issueType: 3, message: "There is a problem with the subtitles." },
  { type: "picture", label: "Picture", hint: "Blurry, dark or stuttering", icon: "movie", issueType: 1, message: "There is a problem with the picture." },
  { type: "other", label: "Something else", hint: "Won’t play, wrong episode", icon: "warning", issueType: 4, message: "Something is wrong with it." },
];

export const problemOf = (type: unknown) => PROBLEMS.find((p) => p.type === type);
export const problemOfIssueType = (issueType: number) => PROBLEMS.find((p) => p.issueType === issueType) ?? PROBLEMS[PROBLEMS.length - 1];

export interface ReportAnswer {
  /** The author's name is not shown: an answer sent with the API key carries its owner's. */
  who: "you" | "answer";
  message: string;
  at?: string;
}

export interface ProblemReport {
  id: number;
  title: string;
  kind: MediaKind;
  year?: number;
  art?: string;
  tmdbId?: number;
  tvdbId?: number;
  type: ProblemType;
  state: "open" | "resolved";
  /** Series only; 0 or missing means all of them. */
  season?: number;
  episode?: number;
  sentAt?: string;
  /** What the person wrote themselves. */
  note: string;
  answers: ReportAnswer[];
}

export interface MyReports {
  reports: ProblemReport[];
  /** false when they could not be read, so an empty list says nothing. */
  ok: boolean;
  /** false when no request account belongs to this person. */
  linked: boolean;
}

/** What the browser says about the title; the server finds the rest. */
export interface ReportSubject {
  kind: MediaKind;
  tmdbId?: number;
  tvdbId?: number;
}

export interface ReportInput extends ReportSubject {
  type: ProblemType;
  note: string;
  season?: number;
  episode?: number;
}

export type ReportOptions =
  | { status: "ready"; seasons: { season: number; episodes: number }[]; open: ProblemReport[] }
  | { status: "no-account" }
  | { status: "failed"; message: string };

export interface ReportResult {
  ok: boolean;
  message: string;
  /** The open report that was already there. */
  report?: ProblemReport;
}

export function episodeText(r: Pick<ProblemReport, "season" | "episode">): string {
  if (!r.season) return "";
  return r.episode ? `Season ${r.season}, episode ${r.episode}` : `Season ${r.season}`;
}

export function reportStateText(r: Pick<ProblemReport, "state" | "answers">): string {
  if (r.state === "resolved") return "Sorted";
  return r.answers.some((a) => a.who === "answer") ? "Answered, still open" : "Waiting for an answer";
}
