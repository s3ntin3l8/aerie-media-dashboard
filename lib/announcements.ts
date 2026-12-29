// ============================================================
// AERIE — announcements: what browser and server share (client-safe)
// Times travel as ISO strings in UTC; the browser writes them in the
// person's own time zone.
// ============================================================

export const MAX_ANNOUNCEMENT = 280;

export interface Announcement {
  id: number;
  text: string;
  startsAt: string;
  /** null → until it is removed. Never null for planned maintenance. */
  endsAt: string | null;
  maintenance: boolean;
  /** Also sent to people's devices when it starts. */
  notify: boolean;
  /** Showing now, by the server's clock. */
  current: boolean;
  /** This person has hidden it on Discover. */
  hidden: boolean;
}

/** What "Tell everyone" sends. `startsAt: null` means now. */
export interface AnnouncementInput {
  text: string;
  startsAt: string | null;
  endsAt: string | null;
  maintenance: boolean;
  notify?: boolean;
}

export type AnnouncementResult = { ok: true } | { ok: false; message: string };

export interface AnnouncementValues {
  text: string;
  startsAt: Date;
  endsAt: Date | null;
  maintenance: boolean;
  notify: boolean;
}

/** Characters as a person counts them: an emoji is one. */
export const textLength = (text: string) => Array.from(text).length;

const instant = (value: unknown): Date | null => {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** The one set of rules, for the dialog and, again, on the server. Whole seconds, as they are stored. */
export function checkAnnouncement(input: AnnouncementInput, now: Date): AnnouncementValues | { error: string } {
  if (!input || typeof input.text !== "string") return { error: "Write a message." };
  const text = input.text.replace(/\r\n?/g, "\n").trim();
  if (!text) return { error: "Write a message." };
  if (textLength(text) > MAX_ANNOUNCEMENT) return { error: `Keep it to ${MAX_ANNOUNCEMENT} characters.` };
  if (typeof input.maintenance !== "boolean") return { error: "Say whether this is planned maintenance." };
  const from = input.startsAt === null ? now : instant(input.startsAt);
  if (!from) return { error: "Choose when it starts." };
  const until = input.endsAt === null ? null : instant(input.endsAt);
  if (input.endsAt !== null && !until) return { error: "Choose when it ends." };
  if (input.maintenance && !until) return { error: "Planned maintenance needs an end time." };
  // Compared as they are stored, or an end inside this second could pass and be over once saved.
  const seconds = (date: Date) => new Date(Math.floor(date.getTime() / 1000) * 1000);
  const startsAt = seconds(from);
  const endsAt = until && seconds(until);
  if (endsAt) {
    if (endsAt <= startsAt) return { error: "The end must be after the start." };
    if (endsAt <= now) return { error: "That end is already over." };
  }
  return { text, startsAt, endsAt, maintenance: input.maintenance, notify: input.notify === true };
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** "22:00", "tomorrow, 02:00" or "Fri 1 Jan, 02:00", in the browser's time zone. */
export function formatWhen(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (sameDay(date, now)) return time;
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (sameDay(date, tomorrow)) return `tomorrow, ${time}`;
  return `${date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }).replace(",", "")}, ${time}`;
}
