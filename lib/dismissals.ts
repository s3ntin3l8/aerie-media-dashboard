// ============================================================
// AERIE — problems on System that someone has put away (pure, client-safe)
// Each person has their own list. An entry hides its problem until the
// problem gets worse, or is over (lib/background/dismissals.ts).
// ============================================================
import type { Problem, ProblemTone } from "@/lib/systemProblems";

export interface Dismissal {
  /** `Problem.key`, which stays the same for as long as the problem lasts. */
  key: string;
  /** How bad it was then. */
  tone: ProblemTone;
  /** What it said then, in one line. */
  title: string;
  /** ISO time. */
  at: string;
}

export type DismissalInput = Omit<Dismissal, "at">;

/** The newest ones a person keeps. */
export const MAX_DISMISSALS = 200;
export const MAX_KEY = 4_000;
const MAX_TITLE = 300;
const KEY = /^(service|key|disk|warning|cert):[\s\S]/;

const isTone = (tone: unknown): tone is ProblemTone => tone === "bad" || tone === "warn";

export const isDismissalKey = (key: unknown): key is string => typeof key === "string" && key.length <= MAX_KEY && KEY.test(key);

/** What a browser sent, cut to what is stored; null when it isn't a dismissal. */
export function checkDismissal(input: unknown): DismissalInput | null {
  const { key, tone, title } = (input ?? {}) as Partial<Record<keyof DismissalInput, unknown>>;
  if (!isDismissalKey(key) || !isTone(tone) || typeof title !== "string") return null;
  const text = Array.from(title.replace(/\s+/g, " ").trim()).slice(0, MAX_TITLE).join("");
  return text ? { key, tone, title: text } : null;
}

/** The stored column. Null (nobody dismissed anything yet) and anything unreadable are an empty list. */
export function parseDismissals(raw: string | null | undefined): Dismissal[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(list)) return [];
    return list.filter((d): d is Dismissal => Boolean(d) && isDismissalKey(d.key) && isTone(d.tone) && typeof d.title === "string" && typeof d.at === "string");
  } catch {
    return [];
  }
}

const hides = (d: Dismissal, p: Problem) => d.key === p.key && !(d.tone === "warn" && p.tone === "bad");

/** The problems to show, and the put away ones by date. One that got worse is only in the first. */
export function splitDismissed(all: Problem[], stored: readonly Dismissal[]): { problems: Problem[]; dismissed: Dismissal[] } {
  const problems = all.filter((p) => !stored.some((d) => hides(d, p)));
  const shown = new Set(problems.map((p) => p.key));
  const dismissed = stored.filter((d) => !shown.has(d.key)).sort((a, b) => b.at.localeCompare(a.at));
  return { problems, dismissed };
}
