// ============================================================
// AERIE — problem reports: types and words (client-safe)
// Friends read these, so they name no service, host or error.
// ============================================================
import type { MediaKind } from "@/lib/types";

export const MAX_NOTE = 500;
/** The longest answer to a report, checked on the server too. */
export const MAX_ANSWER = 500;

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

/** What Radarr/Sonarr know of the reported file; no service is named. */
export interface ReportFacts {
  quality?: string;
  sizeBytes?: number;
  /** Those of any file. */
  audioLanguages: string[];
  /** Those every file has. */
  sharedLanguages?: string[];
  /** Picture and sound format, only where all files agree. */
  picture?: string;
  sound?: string;
  /** Missing when it couldn't be read. */
  subtitles?: string[];
}

/** One report as someone who answers them gets it. */
export interface InboxReport {
  id: number;
  title: string;
  kind: MediaKind;
  year?: number;
  art?: string;
  tmdbId?: number;
  tvdbId?: number;
  type: ProblemType;
  state: "open" | "resolved";
  season?: number;
  episode?: number;
  sentAt?: string;
  reporterName: string;
  /** What they wrote. */
  note: string;
  answers: { who: "you" | "reporter" | "answer"; message: string; at?: string }[];
  /** "Only Italian sound": only when the file shows it. */
  finding?: string;
  facts?: ReportFacts;
  /** The release chosen for it, and how its download is going. */
  replacement?: Replacement;
}

/** `refused`: downloaded, and not imported because it isn't rated higher than the file here. */
export type ReplacementState = "coming" | "replaced" | "failed" | "refused";

export interface Replacement {
  state: ReplacementState;
  /** What happened to the old release. */
  notes: string[];
  /** The import dialog of the refused download, for people with `downloads` write. */
  importHref?: string;
}

export interface InboxReports {
  reports: InboxReport[];
  /** false when they could not be read, so an empty list says nothing. */
  ok: boolean;
}

export interface AnswerResult {
  ok: boolean;
  message: string;
  /** The report is not as it was shown: read the list again. */
  changed?: boolean;
  /** The answer was sent, although closing failed. */
  answered?: boolean;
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

const andList = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : (items[0] ?? ""));
const sizeText = (bytes: number) => (bytes >= 1024 ** 3 ? `${Math.round(bytes / 1024 ** 3)} GB` : `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`);

/** "Bluray-1080p · 8 GB · Sound: Italian · Subtitles: none" */
export function factsText(f: ReportFacts): string {
  return [
    f.quality,
    f.sizeBytes ? sizeText(f.sizeBytes) : "",
    f.audioLanguages.length > 0 ? `Sound: ${andList(f.audioLanguages)}` : "",
    f.subtitles ? `Subtitles: ${andList(f.subtitles) || "none"}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

export function reportStateText(r: Pick<ProblemReport, "state" | "answers">): string {
  if (r.state === "resolved") return "Sorted";
  return r.answers.some((a) => a.who === "answer") ? "Answered, still open" : "Waiting for an answer";
}
