import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/client", () => ({ db: {}, schema: {} }));

import { forecastDisk, forecastText, utcDay, type DiskDay } from "@/lib/data/diskForecast";

const DAY = 86_400_000;
const NOW = Date.parse("2026-06-30T12:00:00Z");
const TOTAL = 1000;

/** One reading a day, the last one today. */
const history = (used: number[], total = TOTAL): DiskDay[] =>
  used.map((usedBytes, i) => ({ day: utcDay(NOW - (used.length - 1 - i) * DAY), usedBytes, totalBytes: total }));
const steady = (days: number, last: number, perDay: number) => Array.from({ length: days }, (_, i) => last - (days - 1 - i) * perDay);
const daysOff = (date: Date | null) => (date ? Math.round((date.getTime() - Date.parse(utcDay(NOW))) / DAY) : null);

describe("forecastDisk", () => {
  it("follows steady growth", () => {
    expect(daysOff(forecastDisk(history(steady(30, 800, 2)), NOW))).toBe(100);
  });

  it("says nothing without growth or when the disk shrinks", () => {
    expect(forecastDisk(history(steady(30, 800, 0)), NOW)).toBeNull();
    expect(forecastDisk(history(steady(30, 800, -1)), NOW)).toBeNull();
  });

  it("says nothing about a disk that is full already", () => {
    expect(forecastDisk(history(steady(30, 1000, 2)), NOW)).toBeNull();
  });

  it("starts again after a drop of more than 5% of the disk", () => {
    const before = steady(10, 900, 5);
    expect(daysOff(forecastDisk(history([...before, ...steady(20, 600, 4)]), NOW))).toBe(100);
    // Too few days since the tidying up.
    expect(forecastDisk(history([...steady(20, 900, 5), ...steady(10, 600, 4)]), NOW)).toBeNull();
  });

  it("counts tidying up over several days as one drop", () => {
    const used = [...steady(10, 900, 1), 870, 840, ...steady(13, 700, 1)];
    expect(forecastDisk(history(used), NOW)).toBeNull();
  });

  it("keeps a small drop", () => {
    expect(forecastDisk(history([...steady(15, 750, 4), ...steady(15, 760, 4)]), NOW)).not.toBeNull();
  });

  it("needs 14 days within the last 30", () => {
    expect(forecastDisk(history(steady(13, 800, 2)), NOW)).toBeNull();
    expect(forecastDisk(history(steady(14, 800, 2)), NOW)).not.toBeNull();
    const old = history(steady(60, 800, 2)).slice(0, 40);
    expect(forecastDisk(old, NOW)).toBeNull();
  });

  it("is not bent by gaps", () => {
    const rows = history(steady(30, 800, 2)).filter((_, i) => i % 2 === 1);
    expect(daysOff(forecastDisk(rows, NOW))).toBe(100);
  });

  it("starts a new history when the size changes", () => {
    const grown = [...history(steady(30, 800, 2)).slice(0, 20), ...history(steady(30, 800, 2), 2000).slice(20)];
    expect(forecastDisk(grown, NOW)).toBeNull();
    const longAgo = [...history(steady(30, 800, 2), 500).slice(0, 10), ...history(steady(30, 800, 2)).slice(10)];
    expect(daysOff(forecastDisk(longAgo, NOW))).toBe(100);
  });
});

describe("forecastText", () => {
  const inDays = (n: number) => forecastText(new Date(NOW + n * DAY), NOW);

  it("uses rough steps and says nothing beyond a year", () => {
    expect(inDays(0)).toBe("Full in about a day at the current pace");
    expect(inDays(5)).toBe("Full in about 5 days at the current pace");
    expect(inDays(21)).toBe("Full in about 3 weeks at the current pace");
    expect(inDays(91)).toBe("Full in about 3 months at the current pace");
    expect(inDays(365)).toBe("Full in about 12 months at the current pace");
    expect(inDays(366)).toBeNull();
    expect(forecastText(null, NOW)).toBeNull();
  });
});
