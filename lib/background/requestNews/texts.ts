// ============================================================
// AERIE — job `requests`, step 3: what a message says (server-only)
// Plain words: no service, host or error.
// ============================================================
import "server-only";

export interface Text {
  title: string;
  body: string;
}

const seasonsText = (seasons: number[]) => {
  if (seasons.length === 0) return "";
  if (seasons.length === 1) return `Season ${seasons[0]}. `;
  return `Seasons ${seasons.slice(0, -1).join(", ")} and ${seasons.at(-1)}. `;
};

/** "today", "yesterday" or how long ago, by the calendar of the server. */
export function ago(then: number, now: number): string {
  const day = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
  const days = Math.round((day(now) - day(then)) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return days < 14 ? `${days} days ago` : "a while ago";
}

export const askedText = (name: string | undefined, title: string, seasons: number[]): Text => ({
  title: `${name || "Someone"} would like to watch ${title}`,
  body: `${seasonsText(seasons)}It needs an OK. Tap to approve or decline.`,
});

export const approvedText = (title: string, seasons: number[]): Text => ({
  title: `${title} was approved`,
  body: `${seasonsText(seasons)}You’ll hear from us when it’s ready.`,
});

export const declinedText = (title: string, reason: string | null): Text => ({
  title: `${title} was declined`,
  body: reason?.trim() || "Tap to see your requests.",
});

export const readyText = (title: string, asked: number, now: number, watch: boolean): Text => ({
  title: `${title} is ready`,
  body: `You asked for it ${ago(asked, now)}.${watch ? " Tap to watch." : ""}`,
});

export function episodesText(title: string, season: number, count: number, whole: boolean, watch: boolean): Text {
  const name = `${title}, season ${season}`;
  return {
    title: whole ? `${name} is ready` : `${name}: ${count} new episode${count === 1 ? "" : "s"}`,
    body: watch ? "Tap to watch." : "Tap to see your requests.",
  };
}
