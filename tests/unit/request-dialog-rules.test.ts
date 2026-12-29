import { describe, it, expect } from "vitest";
import { askLabel, overLimit, periodText, preselect, usedText, type SeasonOption } from "@/lib/requests/dialog";

const seasons = (n: number, blocked: Record<number, SeasonOption["blocked"]> = {}, specials = false): SeasonOption[] => [
  ...Array.from({ length: n }, (_, i) => ({ number: i + 1, episodes: 8, blocked: blocked[i + 1] })),
  ...(specials ? [{ number: 0, episodes: 2 }] : []),
];

describe("preselect", () => {
  it.each([
    [1, [1]],
    [3, [1, 2, 3]],
    [4, [1]],
  ])("with %i seasons", (n, chosen) => expect(preselect(seasons(n))).toEqual(chosen));

  it("never takes Specials, and doesn't count them as a season", () => {
    expect(preselect(seasons(3, {}, true))).toEqual([1, 2, 3]);
  });

  it("takes the first that can be chosen", () => {
    expect(preselect(seasons(5, { 1: "here", 2: "requested" }))).toEqual([3]);
    expect(preselect(seasons(3, { 2: "partly" }))).toEqual([1, 3]);
  });

  it("starts a change with the request's own seasons", () => {
    expect(preselect(seasons(5, { 1: "here" }, true), [1, 3, 0])).toEqual([3, 0]);
  });
});

describe("the limit in words", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  const quota = { limit: 10, used: 3, left: 7, days: 7 };

  it("says what is used in its period", () => {
    expect(usedText("series", quota)).toBe("3 of 10 seasons used this week");
    expect(usedText("movie", { ...quota, limit: 1, days: 30 })).toBe("3 of 1 movie used in these 30 days");
    expect([periodText(1), periodText(14), periodText(0)]).toEqual([" today", " in these 14 days", ""]);
  });

  it("doesn't count seasons that are free to keep", () => {
    const q = { ...quota, left: 1, free: [1, 2] };
    expect(overLimit("series", q, [1, 2, 3])).toBeNull();
    expect(overLimit("series", q, [1, 3, 4])).toContain("1 season left");
  });

  it("says why a selection is too much", () => {
    expect(overLimit("series", quota, many(7))).toBeNull();
    expect(overLimit("series", null, many(99))).toBeNull();
    expect(overLimit("series", { ...quota, left: 1 }, many(2))).toBe("You have 1 season left this week. Choose fewer seasons.");
    expect(overLimit("series", { ...quota, left: 0 }, many(1))).toBe("You have no seasons left this week. Try again later.");
  });

  it("labels the button after what is chosen", () => {
    expect([askLabel("movie", []), askLabel("series", []), askLabel("series", [2]), askLabel("series", [0]), askLabel("series", [1, 2])]).toEqual(
      ["Ask for this movie", "Choose a season", "Ask for season 2", "Ask for Specials", "Ask for 2 seasons"],
    );
  });
});
