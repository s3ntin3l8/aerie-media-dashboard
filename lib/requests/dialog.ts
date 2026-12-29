// ============================================================
// AERIE — the request dialog's rules (client-safe, pure)
// What can be chosen, what is preselected and what the limit allows.
// The server checks a request with the same functions.
// ============================================================
import type { MediaKind } from "@/lib/types";

/** Why a title or season can't be asked for. */
export type Blocked = "here" | "partly" | "requested";

export interface SeasonOption {
  /** 0 is Specials */
  number: number;
  episodes: number;
  blocked?: Blocked;
}

export interface RequestQuota {
  limit: number;
  used: number;
  /** how many can be chosen now */
  left: number;
  days: number;
  /** seasons of the request being changed that don't count against `left` */
  free?: number[];
}

export interface RequestTitle {
  title: string;
  year?: number;
  /** a movie that can't be asked for */
  blocked?: Blocked;
  /** series only: regular seasons in order, Specials last */
  seasons: SeasonOption[];
}

export type RequestOptions =
  | (RequestTitle & {
      status: "ready";
      kind: MediaKind;
      tmdbId: number;
      /** null without a limit */
      quota: RequestQuota | null;
      /** the seasons of the request being changed */
      own: number[];
    })
  | { status: "no-account" }
  | { status: "failed"; message: string };

export const BLOCKED_TEXT: Record<Blocked, string> = {
  here: "Already here",
  partly: "Partly here",
  requested: "Already asked for",
};

export const seasonName = (n: number) => (n === 0 ? "Specials" : `Season ${n}`);

/** Up to three seasons are all preselected, with more only the first. Specials never. */
export function preselect(seasons: SeasonOption[], own: number[] = []): number[] {
  const open = seasons.filter((s) => !s.blocked);
  if (own.length > 0) return open.filter((s) => own.includes(s.number)).map((s) => s.number);
  const regular = open.filter((s) => s.number > 0).map((s) => s.number);
  return seasons.filter((s) => s.number > 0).length <= 3 ? regular : regular.slice(0, 1);
}

export function periodText(days: number): string {
  if (!days) return "";
  if (days === 1) return " today";
  if (days === 7) return " this week";
  return ` in these ${days} days`;
}

const unit = (kind: MediaKind, n: number) => `${kind === "series" ? "season" : "movie"}${n === 1 ? "" : "s"}`;

export const usedText = (kind: MediaKind, q: RequestQuota) =>
  `${q.used} of ${q.limit} ${unit(kind, q.limit)} used${periodText(q.days)}`;

/** Why this many can't be asked for now, or null. */
export function overLimit(kind: MediaKind, q: RequestQuota | null, seasons: number[]): string | null {
  if (!q) return null;
  const count = kind === "movie" ? 1 : seasons.filter((n) => !q.free?.includes(n)).length;
  if (count <= q.left) return null;
  if (q.left === 0) return `You have no ${unit(kind, 2)} left${periodText(q.days)}. Try again later.`;
  return `You have ${q.left} ${unit(kind, q.left)} left${periodText(q.days)}. Choose fewer seasons.`;
}

/** What the server refuses, in plain words, or null. */
export function refusal(kind: MediaKind, t: RequestTitle, seasons: number[], quota: RequestQuota | null): string | null {
  if (kind === "movie") {
    if (t.blocked === "requested") return `“${t.title}” has already been asked for.`;
    if (t.blocked) return `“${t.title}” is already here.`;
    return overLimit(kind, quota, []);
  }
  if (seasons.length === 0) return "Choose at least one season.";
  for (const n of seasons) {
    const season = t.seasons.find((s) => s.number === n);
    if (!season) return "One of those seasons doesn’t exist.";
    if (season.blocked === "requested") return `${seasonName(n)} has already been asked for.`;
    if (season.blocked) return `${seasonName(n)} is ${season.blocked === "partly" ? "partly" : "already"} here.`;
  }
  return overLimit(kind, quota, seasons);
}

/** The label of the one main button. */
export function askLabel(kind: MediaKind, chosen: number[]): string {
  if (kind === "movie") return "Ask for this movie";
  if (chosen.length === 0) return "Choose a season";
  if (chosen.length === 1) return `Ask for ${chosen[0] === 0 ? "Specials" : `season ${chosen[0]}`}`;
  return `Ask for ${chosen.length} seasons`;
}
