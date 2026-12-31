// ============================================================
// AERIE — space per person, as the browser gets it (client-safe, pure)
// The answer of GET /api/library/space/people and its texts.
// ============================================================
import type { LibraryKind } from "./libraryTypes";
import { quietSince, type HistoryState, type LastPlayed, type NoHistory } from "./watchTypes";

/** The key of the row for titles without a request. */
export const NOT_REQUESTED = "none";
/** `u<Overseerr id>`, "gone" for requests whose person no longer exists, or NOT_REQUESTED. */
export const PERSON_KEY = /^(u[1-9]\d{0,9}|gone|none)$/;
export const personKey = (overseerrId: number | undefined) => (overseerrId && overseerrId > 0 ? `u${overseerrId}` : "gone");

export interface SpacePerson {
  key: string;
  name: string;
  you: boolean;
  titles: number;
  sizeBytes: number;
  /** Not watched for 12 months; absent without a viewing history. */
  quietBytes?: number;
}

export interface SpaceTitle {
  kind: LibraryKind;
  title: string;
  year?: number;
  poster?: string;
  /** Series: of this person's seasons only. */
  sizeBytes: number;
  tmdbId?: number;
  tvdbId?: number;
  /** Series: this person's seasons with files. */
  seasons?: number[];
  /** Series: the largest of them. */
  largestSeason?: number;
  added?: string;
  lastPlayed: LastPlayed;
  quiet: boolean;
}

/** Why nothing can be counted by person. */
export type PeopleProblem = "no-requests" | "requests-unread" | "requests-incomplete";

export interface SpacePeople {
  people: SpacePerson[];
  problem?: PeopleProblem;
  /** Couldn't be read, so these aren't counted. */
  unread: LibraryKind[];
  history: HistoryState;
  /** Only when one person was asked for, largest first. */
  titles?: SpaceTitle[];
}

export const PROBLEM_TEXT: Record<PeopleProblem, string> = {
  "no-requests": "Requests aren’t set up, so nothing can be counted by person.",
  "requests-unread": "The requests can’t be read right now, so nothing can be counted by person.",
  "requests-incomplete": "There are too many requests to read them all, so nothing is counted by person.",
};

export const NO_HISTORY_TEXT: Record<NoHistory, string> = {
  none: "When titles were last watched isn’t shown: there is no viewing history to read.",
  "other-server": "When titles were last watched isn’t shown: one of your streaming services keeps no history.",
  untracked: "When titles were last watched isn’t shown: what some people watch isn’t kept in the viewing history.",
  unreadable: "When titles were last watched isn’t shown: the viewing history can’t be read right now.",
};

export const UNREAD_TEXT: Record<LibraryKind, string> = {
  movie: "Movies can’t be read right now, so they aren’t counted.",
  series: "Series can’t be read right now, so they aren’t counted.",
};

export const HOW_COUNTED = "Each title counts for the first person who asked for it, and a series counts season by season.";

const GiB = 1024 ** 3;

/** "2.4 TB", "900 GB", "48.6 GB". */
export function spaceText(bytes: number): string {
  if (bytes >= 1024 * GiB) return `${(bytes / (1024 * GiB)).toFixed(1)} TB`;
  if (bytes >= 100 * GiB) return `${Math.round(bytes / GiB)} GB`;
  if (bytes >= GiB) return `${Number((bytes / GiB).toFixed(1))} GB`;
  return bytes > 0 ? `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB` : "0 GB";
}

export const titlesText = (n: number) => `${n} ${n === 1 ? "title" : "titles"}`;

const list = (parts: string[]) => (parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);

/** "Movie, 2025" or "Series, seasons 1 and 2"; season 0 is "specials". */
export function kindText(t: SpaceTitle): string {
  if (t.kind === "movie") return t.year ? `Movie, ${t.year}` : "Movie";
  const numbers = (t.seasons ?? []).filter((n) => n > 0);
  const parts = [
    ...(numbers.length ? [`${numbers.length === 1 ? "season" : "seasons"} ${list(numbers.map(String))}`] : []),
    ...(t.seasons?.includes(0) ? ["specials"] : []),
  ];
  return parts.length ? `Series, ${list(parts)}` : "Series";
}

const DAY = 86_400_000;

const monthsBetween = (from: number, to: number) => {
  const a = new Date(from);
  const b = new Date(to);
  const months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  return b.getUTCDate() < a.getUTCDate() ? months - 1 : months;
};

/** What a title's line says about watching; null without a history. */
export function watchedText(t: SpaceTitle, history: HistoryState, now: number): string | null {
  if (!history.known) return null;
  if (!t.lastPlayed.known) return "Last watch not known";
  const { at } = t.lastPlayed;
  if (t.quiet) return `Not watched for ${monthsBetween(quietSince(t.lastPlayed, t.added, history)!, now)} months`;
  if (!at) return "Never watched";
  const days = Math.floor(now / DAY) - Math.floor(Date.parse(at) / DAY);
  if (days <= 0) return "Last watched today";
  if (days === 1) return "Last watched yesterday";
  if (days < 60) return `Last watched ${days} days ago`;
  return `Last watched ${monthsBetween(Date.parse(at), now)} months ago`;
}

/** The sentence on a waiting request; null when there is nothing certain to say. */
export function askerText(data: SpacePeople | null, key: string | undefined): string | null {
  if (!data || data.problem || data.unread.length > 0) return null;
  const person = data.people.find((p) => p.key === key);
  if (!person || person.key === "gone" || person.sizeBytes === 0) return null;
  const whose = person.you ? "Your" : `${person.name.split(" ")[0]}’s`;
  const first = `${whose} titles use ${spaceText(person.sizeBytes)}.`;
  return person.quietBytes ? `${first} Nobody has watched ${spaceText(person.quietBytes)} of that for 12 months.` : first;
}
