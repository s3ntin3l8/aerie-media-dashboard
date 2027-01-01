// ============================================================
// AERIE — the simple status as it reaches the browser (client-safe)
// Finished texts and states only: no hosts, error texts, figures or
// ids of services the person may not see.
// Built by lib/data/simpleStatus.ts.
// ============================================================

export type StatusTone = "ok" | "warn" | "bad" | "unknown" | "planned";
export type QuestionKey = "watching" | "requesting" | "titles" | "speed";

export interface StatusAnswer {
  key: QuestionKey;
  title: string;
  tone: StatusTone;
  /** The state in words ("Working", "Delayed"). */
  word: string;
  text: string;
}

export interface SimpleStatus {
  /** The short status in the top bar; `short` is for the phone. */
  chip: { tone: StatusTone; text: string; short: string };
  headline: string;
  detail: string;
  /** A way on when something else still works. */
  link?: { label: string; /** The id of the app it opens. */ app: string };
  answers: StatusAnswer[];
  /** Announcements showing now, hidden on Discover or not. */
  notices?: { id: number; text: string }[];
  /** ISO end of the planned maintenance that some answers have the `planned` tone for. */
  plannedUntil?: string;
  /** ISO time of the reading. */
  checkedAt: string;
}

export function cantCheck(checkedAt: string): SimpleStatus {
  return {
    chip: { tone: "unknown", text: "Can't check right now", short: "Unknown" },
    headline: "Can't check right now",
    detail: "We can't tell whether everything works. Try again in a moment.",
    answers: [],
    checkedAt,
  };
}
