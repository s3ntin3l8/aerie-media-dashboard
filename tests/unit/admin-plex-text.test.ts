import { describe, it, expect } from "vitest";
import { howOften, lastScan, libraryKind } from "@/lib/admin/plexText";

describe("how often Plex runs a task", () => {
  it.each([
    [1, true, "Daily"],
    [3, true, "Every 3 days"],
    [7, true, "Weekly"],
    [14, true, "Every 2 weeks"],
    [0, true, "Not scheduled"],
    [3, false, "Turned off in Plex"],
  ])("%i days, on: %s → %s", (days, enabled, words) => {
    expect(howOften(days, enabled)).toBe(words);
  });
});

describe("when a library was last scanned", () => {
  const now = 1_000_000_000_000;
  const before = (seconds: number) => now / 1000 - seconds;
  it.each([
    [20, "Just now"],
    [60, "1 minute ago"],
    [7200, "2 hours ago"],
    [26 * 3600, "Yesterday"],
    [72 * 3600, "3 days ago"],
  ])("%i seconds ago → %s", (seconds, words) => {
    expect(lastScan(before(seconds), now)).toBe(words);
  });

  it("says Never when Plex gives no time", () => expect(lastScan(undefined, now)).toBe("Never"));
});

describe("a library's kind", () => {
  it("names what Plex calls show and artist", () => {
    expect(["movie", "show", "artist", "photo", "other"].map(libraryKind)).toEqual(["Movies", "Series", "Music", "Photos", "Library"]);
  });
});
