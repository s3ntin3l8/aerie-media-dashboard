// ============================================================
// AERIE — what the start page says (client-safe, pure)
// ============================================================
import { dayOf, formatDay, DAY_MS } from "@/lib/days";
import type { NewHereItem } from "@/lib/data/newHere";
import type { DiscoverItem, DiscoverState, MediaKind, MediaRequest, RequestStatus, UpcomingItem } from "@/lib/types";

export const titleKey = (item: Pick<DiscoverItem, "id" | "kind">) => `${item.kind}:${item.id}`;

/** What can be said about a partly available series. No number is made up. */
export function partialText(item: Pick<DiscoverItem, "episodes">): string {
  return item.episodes ? `${item.episodes.have} of ${item.episodes.total} episodes` : "Partly available";
}

export type TitleState = { kind: "library" | "partial" | "way" | "requestable"; text: string };

/** `sent` is the state of a request made on this page a moment ago. */
export function titleState(item: DiscoverItem, sent?: RequestStatus): TitleState {
  if (item.state === "partial") return { kind: "partial", text: partialText(item) };
  const state: DiscoverState | null = sent ?? item.state;
  if (state === "available") return { kind: "library", text: "In the library" };
  if (state === "pending" || state === "approved" || state === "processing") return { kind: "way", text: "On its way" };
  return { kind: "requestable", text: "Request" };
}

export const REQUESTS_SHOWN = 3;

/** This person's requests, most recently changed first. */
export function ownRequests(requests: MediaRequest[], userId: string): MediaRequest[] {
  return requests
    .filter((r) => r.portalUser === userId)
    .sort((a, b) => Date.parse(b.modified ?? "") - Date.parse(a.modified ?? "") || 0)
    .slice(0, REQUESTS_SHOWN);
}

export function requestState(r: MediaRequest): { text: string; tone: "ready" | "way" | "waiting" | "off" } {
  if (r.partial) return { text: partialText(r), tone: "way" };
  switch (r.status) {
    case "available":
      return { text: "Ready to watch", tone: "ready" };
    case "approved":
    case "processing":
      return { text: "On its way", tone: "way" };
    case "pending":
      return { text: "Waiting for approval", tone: "waiting" };
    case "declined":
      return { text: "Declined", tone: "off" };
    default:
      return { text: "Could not be added", tone: "off" };
  }
}

export function requestSubtitle(r: MediaRequest): string {
  if (r.kind !== "series") return r.year ? `Movie, ${r.year}` : "Movie";
  if (!r.seasons?.length) return "Series";
  return r.seasons.length === 1 ? `Season ${r.seasons[0]}` : `Seasons ${r.seasons.join(", ")}`;
}

export const POPULAR_SHOWN = 12;

/** "Popular right now": what is trending, else popular movies and series taken in turn. */
export function popularTitles(feeds: { trending: DiscoverItem[]; popularMovies: DiscoverItem[]; popularTv: DiscoverItem[] } | null): DiscoverItem[] {
  if (!feeds) return [];
  if (feeds.trending.length > 0) return feeds.trending.slice(0, POPULAR_SHOWN);
  const mixed: DiscoverItem[] = [];
  for (let i = 0; i < Math.max(feeds.popularMovies.length, feeds.popularTv.length); i++) {
    for (const item of [feeds.popularMovies[i], feeds.popularTv[i]]) if (item) mixed.push(item);
  }
  return mixed.slice(0, POPULAR_SHOWN);
}

export interface ComingItem {
  id: string;
  title: string;
  kind: MediaKind;
  art?: string;
  day: number;
  /** "Season 2, episode 9" */
  episode?: string;
  /** The date something airs or is released. Never when it can be watched. */
  when: string;
}

export const COMING_DAYS = 30;
export const COMING_SHOWN = 8;

const dayName = (day: number, today: number | null) => {
  if (today != null && day === today) return "today";
  if (today != null && day === today + DAY_MS) return "tomorrow";
  return formatDay(day, { day: "numeric", month: "long" });
};

function episodeLabel(ep: string | undefined): string | undefined {
  const m = /^S(\d+)E(\d+)/.exec(ep ?? "");
  return m ? `Season ${Number(m[1])}, episode ${Number(m[2])}` : undefined;
}

/** The release of a movie to name: the next one from `today`, or (before that is known) the calendar's. */
function movieRelease(u: UpcomingItem, today: number | null): { day: number; phrase: string } | null {
  const releases = [
    { iso: u.inCinemas, phrase: "In cinemas from" },
    { iso: u.digitalRelease, phrase: "Digital release" },
    { iso: u.physicalRelease, phrase: "On disc from" },
  ]
    .filter((r) => (today == null ? r.iso === u.when : Boolean(r.iso)))
    .map((r) => ({ phrase: r.phrase, day: dayOf(r.iso!, { calendar: true }) }))
    .filter((r): r is { phrase: string; day: number } => r.day != null && (today == null || r.day >= today))
    .sort((a, b) => a.day - b.day);
  if (releases[0]) return releases[0];
  const day = dayOf(u.when, { calendar: true });
  const listed = u.inCinemas || u.digitalRelease || u.physicalRelease;
  return !listed && day != null && (today == null || day >= today) ? { day, phrase: "Released" } : null;
}

/**
 * Monitored titles that are not here yet, by date, one entry per title. `today` is the viewer's
 * calendar day, or null while rendering on the server: then the dates are the calendar's (in UTC)
 * and nothing depends on a clock.
 */
export function comingSoon(upcoming: UpcomingItem[], today: number | null): ComingItem[] {
  const out: ComingItem[] = [];
  for (const u of upcoming) {
    if (!u.monitored || u.hasFile) continue;
    let day: number;
    let when: string;
    if (u.kind === "movie") {
      const release = movieRelease(u, today);
      if (!release) continue;
      day = release.day;
      when = `${release.phrase} ${dayName(day, today)}`;
    } else {
      const aired = dayOf(u.when, { local: today != null });
      if (aired == null) continue;
      day = aired;
      when = today != null && day - today <= DAY_MS ? `Airs ${dayName(day, today)}` : `Airs on ${dayName(day, today)}`;
    }
    if (today != null && (day < today || day > today + COMING_DAYS * DAY_MS)) continue;
    out.push({ id: u.id, title: u.title, kind: u.kind, art: u.art, day, episode: u.kind === "series" ? episodeLabel(u.ep) : undefined, when });
  }
  const seen = new Set<string>();
  return out
    .sort((a, b) => a.day - b.day || a.title.localeCompare(b.title))
    .filter((item) => {
      const key = `${item.kind}:${item.title}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, COMING_SHOWN);
}

/** The line under a "New here" cover. `today` is the viewer's calendar day. */
export function newHereLine(item: NewHereItem, today: number): string {
  if (item.kind === "series") {
    if (!item.episodes) return "New episodes";
    return item.episodes === 1 ? "1 new episode" : `${item.episodes} new episodes`;
  }
  const day = dayOf(item.added);
  if (day == null) return "Added recently";
  const ago = Math.round((today - day) / DAY_MS);
  if (ago <= 0) return "Added today";
  if (ago === 1) return "Added yesterday";
  return ago < 7 ? `Added on ${formatDay(day, { weekday: "long" })}` : `Added ${formatDay(day, { day: "numeric", month: "long" })}`;
}
