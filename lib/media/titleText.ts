// ============================================================
// AERIE — what a title page says in words (client-safe)
// Friends read these, so they name no service, host or error.
// ============================================================
import { dayOf, formatDay } from "@/lib/days";
import type { TitleDetail, TitleSeason } from "@/lib/media/titleTypes";

export type StateTone = "ready" | "way" | "waiting" | "off";

export interface TitleState {
  text: string;
  tone: StateTone;
}

/** "2160p" → "4K"; other resolutions as they are. */
export function sharpness(resolution: string | undefined): string | undefined {
  const lines = Number.parseInt(resolution ?? "", 10);
  if (!lines) return undefined;
  return lines >= 2000 ? "4K" : `${lines}p`;
}

/** "1 h 58 min" */
export function duration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const min = minutes % 60;
  return [h ? `${h} h` : "", min || !h ? `${min} min` : ""].filter(Boolean).join(" ");
}

/** "14 minutes left"; undefined when nothing says how long. */
export function timeLeft(seconds: number | undefined): string | undefined {
  if (!seconds || seconds <= 0) return undefined;
  const min = Math.max(1, Math.ceil(seconds / 60));
  if (min < 60) return `${min} ${min === 1 ? "minute" : "minutes"} left`;
  return `${duration(min)} left`;
}

export function dateText(iso: string | undefined): string | undefined {
  const day = iso ? dayOf(iso) : null;
  return day == null ? undefined : formatDay(day, { day: "numeric", month: "long", year: "numeric" });
}

/** "Today 19:51", "Yesterday 21:12", "2 October 2025" */
export function whenText(iso: string, now: Date = new Date()): string {
  const day = dayOf(iso);
  if (day == null) return "";
  const today = dayOf(now.toISOString())!;
  const clock = new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (day === today) return `Today ${clock}`;
  if (day === today - 86_400_000) return `Yesterday ${clock}`;
  return formatDay(day, { day: "numeric", month: "long", year: "numeric" });
}

/** Episodes here and due, specials left out. A season nobody follows counts all of its episodes. */
export function episodeTally(seasons: TitleSeason[]): { have: number; total: number } {
  const regular = seasons.filter((s) => s.number > 0);
  return {
    have: regular.reduce((n, s) => n + s.episodeFileCount, 0),
    total: regular.reduce((n, s) => n + (s.monitored ? s.episodeCount : s.totalEpisodeCount), 0),
  };
}

export const seasonCount = (seasons: TitleSeason[]): string => {
  const n = seasons.filter((s) => s.number > 0).length;
  return `${n} ${n === 1 ? "season" : "seasons"}`;
};

export const seasonTitle = (n: number): string => (n === 0 ? "Specials" : `Season ${n}`);

export function seasonState(season: TitleSeason): TitleState {
  const have = season.episodeFileCount;
  const due = season.monitored ? season.episodeCount : season.totalEpisodeCount;
  if (have > 0 && have >= due) return { text: "Ready to watch", tone: "ready" };
  if (have > 0) return { text: `${have} of ${due} episodes`, tone: "way" };
  if (season.monitored && season.episodeCount === 0 && season.totalEpisodeCount > 0) return { text: "Not out yet", tone: "off" };
  return { text: "Not here", tone: "off" };
}

const REQUESTED: Partial<Record<string, TitleState>> = {
  pending: { text: "Waiting for approval", tone: "waiting" },
  approved: { text: "On its way", tone: "way" },
  processing: { text: "On its way", tone: "way" },
  available: { text: "Ready to watch", tone: "ready" },
  declined: { text: "The request was declined", tone: "off" },
  failed: { text: "The request didn’t go through", tone: "off" },
};

/** The one sentence under the title. */
export function titleState(t: TitleDetail): TitleState {
  const library = t.library;
  const asked = t.request ? REQUESTED[t.request.status] : undefined;
  if (!library) {
    if (!t.libraryKnown) return asked ?? { text: "We can’t check the library right now", tone: "off" };
    return asked ?? { text: "Not here yet", tone: "off" };
  }
  const quality = sharpness(library.file?.resolution);
  const ready: TitleState = { text: quality ? `Ready to watch in ${quality}` : "Ready to watch", tone: "ready" };
  const { have, total } = episodeTally(library.seasons ?? []);
  const some: TitleState = { text: `${have} of ${total} episodes`, tone: "way" };
  switch (library.state) {
    case "available":
      return ready;
    case "partial":
      return some;
    case "downloading": {
      const left = timeLeft(library.download?.etaSec);
      return { text: left ? `On its way, ${left}` : "On its way", tone: "way" };
    }
    default:
      if (asked && asked.tone !== "ready") return asked;
      return library.state === "missing" ? { text: "Not here yet", tone: "off" } : { text: "Not here", tone: "off" };
  }
}

/** Asking is offered only for a title that certainly isn't here and hasn't already been asked for. */
export function canAsk(t: TitleDetail): boolean {
  if (!t.tmdbId || !t.libraryKnown) return false;
  if (t.request && t.request.status !== "declined" && t.request.status !== "failed") return false;
  return !t.library || t.library.state === "missing" || t.library.state === "unmonitored";
}

const EVENTS = { grabbed: "Download started", imported: "Added to the library", failed: "Download failed", deleted: "File deleted" } as const;
export const eventText = (e: keyof typeof EVENTS): string => EVENTS[e];
