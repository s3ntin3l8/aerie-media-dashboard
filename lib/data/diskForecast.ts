// ============================================================
// AERIE — when a disk will be full (server-only)
// From `disk_history`, one reading a day written by the job `disks`.
// `disk_history.disk` is the key that job knows a disk by, without
// its `d:` prefix: the first name the disk was seen under.
// Only the words are sent to the browser, never the date.
// ============================================================
import "server-only";
import { gte } from "drizzle-orm";
import { jobState } from "@/lib/background/state";
import { db, schema } from "@/lib/db/client";
import type { Disk } from "@/lib/systemProblems";
import type { DiskForecastLine } from "@/lib/types";

const DAY_MS = 86_400_000;
const WINDOW_DAYS = 30;
const MIN_DAYS = 14;
/** A fall of more than this share of the disk starts the forecast again. */
const DROP = 0.05;

export interface DiskDay {
  /** UTC day, "2026-03-31". */
  day: string;
  usedBytes: number;
  totalBytes: number;
}

export const utcDay = (at: number) => new Date(at).toISOString().slice(0, 10);

const sameSize = (a: number, b: number) => Math.abs(a - b) <= b * 0.01;

/** The readings that still describe the disk: the same size, and nothing tidied away since. */
function current(history: DiskDay[], now: number): DiskDay[] {
  const from = utcDay(now - (WINDOW_DAYS - 1) * DAY_MS);
  const rows = history.filter((r) => r.day >= from).sort((a, b) => a.day.localeCompare(b.day));
  const total = rows.at(-1)?.totalBytes ?? 0;
  let start = 0;
  let peak = 0;
  rows.forEach((r, i) => {
    if (!sameSize(r.totalBytes, total)) {
      start = i + 1;
      peak = 0;
    } else if (peak - r.usedBytes > total * DROP) {
      // Measured from the highest point, so tidying up over several days counts too.
      start = i;
      peak = r.usedBytes;
    } else peak = Math.max(peak, r.usedBytes);
  });
  return rows.slice(start);
}

/** The day the disk will be full at the pace of the last 30 days, or null when there is no telling. */
export function forecastDisk(history: DiskDay[], now = Date.now()): Date | null {
  const rows = current(history, now);
  if (rows.length < MIN_DAYS) return null;
  // Least squares over the day number, so missing days don't bend the line.
  const x = rows.map((r) => Date.parse(r.day) / DAY_MS);
  const mean = (values: number[]) => values.reduce((s, v) => s + v, 0) / values.length;
  const mx = mean(x);
  const my = mean(rows.map((r) => r.usedBytes));
  const spread = x.reduce((s, v) => s + (v - mx) ** 2, 0);
  const perDay = x.reduce((s, v, i) => s + (v - mx) * (rows[i].usedBytes - my), 0) / spread;
  const last = rows[rows.length - 1];
  const left = last.totalBytes - last.usedBytes;
  // A disk that is full already has nothing left to forecast: the warning above it says so.
  if (!(perDay > 0) || left <= 0) return null;
  const at = new Date((x[x.length - 1] + left / perDay) * DAY_MS);
  // So far off that it is no date at all.
  return Number.isNaN(at.getTime()) ? null : at;
}

const about = (n: number, unit: string) => `Full in about ${n === 1 ? `a ${unit}` : `${n} ${unit}s`} at the current pace`;

/** The one sentence, in rough steps. Null beyond a year. */
export function forecastText(full: Date | null, now = Date.now()): string | null {
  if (!full) return null;
  const days = Math.max(1, Math.round((full.getTime() - now) / DAY_MS));
  if (days > 365) return null;
  if (days < 14) return about(days, "day");
  if (days < 60) return about(Math.round(days / 7), "week");
  return about(Math.round(days / 30.4), "month");
}

/** The line for each of these disks that has one. */
export async function diskForecasts(disks: Disk[], now = Date.now()): Promise<DiskForecastLine[]> {
  if (disks.length === 0) return [];
  const table = schema.diskHistory;
  const [rows, known] = await Promise.all([
    db.select().from(table).where(gte(table.day, utcDay(now - (WINDOW_DAYS - 1) * DAY_MS))),
    // What else each disk has been called: sources name it differently.
    jobState("disks").entries<{ names: string[]; total: number }>("d:"),
  ]);
  return disks.flatMap((disk) => {
    // Full since today's reading.
    if (disk.usedBytes >= disk.totalBytes) return [];
    const hit = [...known].find(([, s]) => s.names.includes(disk.name) && sameSize(s.total, disk.totalBytes));
    const key = hit ? hit[0].slice(2) : disk.name;
    const history = rows.filter((r) => r.disk === key);
    // A size that changed since the last reading has no history yet.
    const latest = history.reduce<DiskDay | undefined>((a, r) => (!a || r.day > a.day ? r : a), undefined);
    if (!latest || !sameSize(latest.totalBytes, disk.totalBytes)) return [];
    const text = forecastText(forecastDisk(history, now), now);
    return text ? [{ name: disk.name, text }] : [];
  });
}
