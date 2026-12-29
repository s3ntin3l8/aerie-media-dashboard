import { describe, it, expect } from "vitest";
import { rankByTitle, searchAnswer } from "@/lib/searchView";
import type { DiscoverItem } from "@/lib/types";

const item = (over: Partial<DiscoverItem> = {}): DiscoverItem => ({ id: "1", title: "T", kind: "movie", year: 2025, rating: 0, state: null, overview: "", ...over });

describe("rankByTitle", () => {
  const found = ["The Night Shift", "Night Tram", "Glasswing", "Night!", "Nightfall"].map((title) => ({ title }));

  it("puts exact matches, then prefixes, first and keeps the order otherwise", () => {
    expect(rankByTitle(found, " night ").map((f) => f.title)).toEqual(["Night!", "Night Tram", "Nightfall", "The Night Shift", "Glasswing"]);
  });

  it("ignores accents and keeps the order without a query", () => {
    expect(rankByTitle([{ title: "Other" }, { title: "Été" }], "ete").map((f) => f.title)).toEqual(["Été", "Other"]);
    expect(rankByTitle(found, "  ")).toEqual(found);
  });
});

describe("searchAnswer", () => {
  it("has one answer for each state", () => {
    expect(searchAnswer(item({ state: "available" }))).toEqual({ kind: "library", text: "In the library" });
    expect(searchAnswer(item({ state: "available", quality: "4K" })).text).toBe("In the library in 4K");
    expect(searchAnswer(item({ state: "partial", kind: "series", episodes: { have: 6, total: 10 } }))).toEqual({ kind: "partial", text: "6 of 10 episodes" });
    expect(searchAnswer(item({ state: "partial", kind: "series" })).text).toBe("Partly available");
    expect(searchAnswer(item({ state: "pending" }))).toEqual({ kind: "waiting", text: "Waiting for an OK" });
    expect(searchAnswer(item({ state: "approved", progress: 64 }))).toEqual({ kind: "way", text: "On its way, 64%", progress: 64 });
    expect(searchAnswer(item({ state: "processing" }))).toEqual({ kind: "way", text: "On its way" });
    for (const state of [null, "declined", "failed"] as const) expect(searchAnswer(item({ state })).kind).toBe("absent");
  });

  it("follows a request made a moment ago", () => {
    expect(searchAnswer(item(), "pending").kind).toBe("waiting");
    expect(searchAnswer(item(), "approved").kind).toBe("way");
  });
});
