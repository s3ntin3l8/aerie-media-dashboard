// ============================================================
// AERIE — calendar days (client-safe)
// A release date is a day on the calendar, the same everywhere. An air
// time is a moment, so its day depends on the viewer's timezone. A "day"
// here is that calendar day as UTC midnight, so formatting it with
// timeZone UTC gives the same text in every runtime.
// ============================================================

export const DAY_MS = 86_400_000;

/**
 * The calendar day of `iso`. `calendar` marks a date-only value (also written as midnight UTC);
 * otherwise it is a moment, read in the local timezone when `local` and in UTC when not.
 */
export function dayOf(iso: string, { calendar = false, local = true }: { calendar?: boolean; local?: boolean } = {}): number | null {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const d = new Date(t);
  const asWritten = calendar || !local || /^\d{4}-\d{2}-\d{2}$/.test(iso);
  return asWritten
    ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
    : Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Today in the local timezone, in the same form. */
export function localToday(now: Date = new Date()): number {
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

export function formatDay(day: number, options: Intl.DateTimeFormatOptions, locale = "en-GB"): string {
  return new Date(day).toLocaleDateString(locale, { ...options, timeZone: "UTC" });
}
