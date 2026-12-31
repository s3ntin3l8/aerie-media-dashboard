// ============================================================
// AERIE — titles nobody has watched for long (client-safe, pure)
// The answer of GET /api/library/unwatched, the removal's input and
// result, and their texts.
// ============================================================
import type { LibraryKind } from "./libraryTypes";
import type { HistoryState, NoHistory } from "./watchTypes";

export const UNWATCHED_PAGE_SIZE = 25;
/** More than this in one call of the removal is refused. */
export const MAX_REMOVE = 50;

export interface UnwatchedTitle {
  kind: LibraryKind;
  /** TMDB id of a movie, TVDB id of a series. */
  externalId: number;
  /** TMDB id of a series too, for its page. */
  tmdbId?: number;
  title: string;
  year?: number;
  poster?: string;
  sizeBytes: number;
  /** null: never played. */
  lastPlayed: string | null;
  /** When the newest of it arrived. */
  added: string;
  /** Only with `approvals` read. Never an address. */
  askedBy?: string;
  /** Marked as leaving soon; `expired` when the 14 days passed and nobody asked to keep it. */
  leaving?: Marking;
}

export interface Marking {
  until: string;
  expired: boolean;
}

/** Marked, but not among the suggestions any more (or they can't be told right now). */
export interface MarkedElsewhere extends Marking {
  kind: LibraryKind;
  externalId: number;
  tmdbId?: number;
  title: string;
}

/** Not suggested although nobody watched them. */
export type KeptOut = "playing" | "downloading" | "requested" | "reported" | "protected" | "replacing";

/** What couldn't be checked. The first five stop all suggestions, the others only their kind. */
export type Unchecked = "playing" | "requests" | "reports" | "protected" | "replacements" | "movies" | "series" | "seriesFiles";

export interface UnwatchedPage {
  items: UnwatchedTitle[];
  total: number;
  totalBytes: number;
  page: number;
  pageSize: number;
  history: HistoryState;
  leftOut: Record<KeptOut, number>;
  /** Not listed because nobody can tell when they were last watched. */
  unknown: number;
  unchecked: Unchecked[];
  marked?: MarkedElsewhere[];
  /** Neither Radarr nor Sonarr holds a title to look at. */
  empty?: boolean;
}

/** null: whether there is a recycle bin couldn't be read. Missing: that service holds nothing here. */
export type Bins = Partial<Record<LibraryKind, boolean | null>>;

export interface RemoveUnwatchedInput {
  titles: { kind: LibraryKind; externalId: number }[];
  /** Stop import lists from adding them again. Counts only when exactly `true`. */
  exclude?: boolean;
  /** What the dialog said about the recycle bins. */
  bins: Bins;
}

export interface RemovalOutcome {
  kind: LibraryKind;
  externalId: number;
  /** `unsure`: there was no clean answer, so it may be gone or not. */
  status: "removed" | "skipped" | "failed" | "unsure";
  /** Why it was skipped or failed, or a warning about a removed one. */
  message?: string;
}

export type RemoveUnwatchedResult =
  | {
      ok: true;
      results: RemovalOutcome[];
      /** The recycle bin is no longer what the dialog said: send nothing more. */
      stopped?: boolean;
    }
  | { ok: false; message: string };

export const titleKey = (t: { kind: LibraryKind; externalId: number }) => `${t.kind}:${t.externalId}`;

export const NO_SUGGESTIONS_TEXT: Record<NoHistory, string> = {
  none: "Nothing is suggested: there is no viewing history to read.",
  "other-server": "Nothing is suggested: one of your streaming services keeps no history.",
  untracked: "Nothing is suggested: what some people watch isn’t kept in the viewing history, so a title could look unwatched although it isn’t.",
  unreadable: "Nothing is suggested: the viewing history can’t be read right now.",
};

export const UNCHECKED_TEXT: Record<Unchecked, string> = {
  playing: "What is playing can’t be checked right now, so nothing is suggested.",
  requests: "The requests can’t all be read right now, so nothing is suggested.",
  reports: "The problem reports can’t be read right now, so nothing is suggested.",
  protected: "Which titles are protected can’t be read right now, so nothing is suggested.",
  replacements: "Which files are being replaced can’t be read right now, so nothing is suggested.",
  movies: "Movies or their downloads can’t be read right now, so no movies are listed.",
  series: "Series or their downloads can’t be read right now, so no series are listed.",
  seriesFiles: "The files of some series can’t be read right now, so they aren’t listed.",
};

const LEFT_OUT: Record<KeptOut, string> = {
  playing: "playing",
  downloading: "downloading",
  requested: "asked for",
  reported: "with a reported problem",
  protected: "protected",
  replacing: "being replaced",
};

/** "Left out: 2 playing and 1 asked for."; null when nothing was. */
export function leftOutText(leftOut: Record<KeptOut, number>): string | null {
  const parts = (Object.keys(LEFT_OUT) as KeptOut[]).filter((k) => leftOut[k] > 0).map((k) => `${leftOut[k]} ${LEFT_OUT[k]}`);
  if (!parts.length) return null;
  return `Left out: ${parts.length < 2 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`}.`;
}

export const unknownText = (n: number) =>
  `${n} ${n === 1 ? "title isn’t" : "titles aren’t"} listed because it isn’t known when ${n === 1 ? "it was" : "they were"} last watched.`;

export const FREED_LATER = "Space may only be freed later: a recycle bin keeps files for a while, and a torrent that is still seeding keeps its own copy.";

const month = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
export const monthText = (iso: string) => month.format(new Date(iso));

export const watchedLine = (t: Pick<UnwatchedTitle, "lastPlayed">) =>
  t.lastPlayed ? `Last watched ${monthText(t.lastPlayed)}` : "Never watched";
