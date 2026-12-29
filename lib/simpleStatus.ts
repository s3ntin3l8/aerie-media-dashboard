// ============================================================
// AERIE — the simple status as it reaches the browser (client-safe)
// Finished texts and states only: no hosts, error texts, figures or
// ids of services the person may not see.
// Built by lib/data/simpleStatus.ts.
// ============================================================

export type StatusTone = "ok" | "warn" | "bad" | "unknown";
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
  link?: { label: string; href: string };
  answers: StatusAnswer[];
  /** How many things are behind the answers. Sent only to people with `system` write. */
  problems?: number;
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
