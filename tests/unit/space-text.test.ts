import { describe, it, expect } from "vitest";
import { findHref } from "@/components/space/findLink";
import { askerText, kindText, spaceText, watchedText, type SpacePeople, type SpaceTitle } from "@/lib/media/spaceTypes";

const GiB = 1024 ** 3;
const NOW = Date.parse("2026-10-15T12:00:00Z");
const history = { known: true as const, since: "2023-01-01" };
const title = (more: Partial<SpaceTitle>): SpaceTitle => ({ kind: "movie", title: "A", sizeBytes: 1, lastPlayed: { known: true, at: null }, quiet: false, ...more });
const played = (at: string | null) => ({ known: true as const, at });

describe("space per person texts", () => {
  it("writes sizes", () => {
    expect([2.4 * 1024, 900, 48.6, 0.5, 0].map((g) => spaceText(g * GiB))).toEqual(["2.4 TB", "900 GB", "48.6 GB", "512 MB", "0 GB"]);
  });

  it("names the kind and the seasons", () => {
    expect(kindText(title({ year: 2025 }))).toBe("Movie, 2025");
    expect(kindText(title({}))).toBe("Movie");
    expect(kindText(title({ kind: "series", seasons: [1] }))).toBe("Series, season 1");
    expect(kindText(title({ kind: "series", seasons: [0, 1, 2] }))).toBe("Series, seasons 1 and 2 and specials");
    expect(kindText(title({ kind: "series", seasons: [] }))).toBe("Series");
  });

  it("says when something was watched", () => {
    const text = (t: SpaceTitle) => watchedText(t, history, NOW);
    expect(text(title({ lastPlayed: played("2026-10-15T01:00:00Z") }))).toBe("Last watched today");
    expect(text(title({ lastPlayed: played("2026-10-14T23:00:00Z") }))).toBe("Last watched yesterday");
    expect(text(title({ lastPlayed: played("2026-10-05T00:00:00Z") }))).toBe("Last watched 10 days ago");
    expect(text(title({ lastPlayed: played("2026-05-01T00:00:00Z") }))).toBe("Last watched 5 months ago");
    expect(text(title({}))).toBe("Never watched");
    expect(text(title({ quiet: true, added: "2025-08-01" }))).toBe("Not watched for 14 months");
    expect(text(title({ lastPlayed: { known: false } }))).toBe("Last watch not known");
    expect(watchedText(title({}), { known: false, why: "none" }, NOW)).toBeNull();
  });

  it("builds the address of Find smaller ones", () => {
    expect(findHref({ kind: "movie", tmdbId: 7 })).toBe("/library/space?tab=optimize&find=movie:7");
    expect(findHref({ kind: "series", tvdbId: 9, season: 2 })).toBe("/library/space?tab=optimize&find=series:9:2");
  });

  it("writes the sentence of a waiting request only when it is certain", () => {
    const person = { key: "u2", name: "Milo Brandt", you: false, titles: 1, sizeBytes: 2.4 * 1024 * GiB, quietBytes: 900 * GiB };
    const data: SpacePeople = { people: [person], unread: [], history };
    expect(askerText(data, "u2")).toBe("Milo’s titles use 2.4 TB. Nobody has watched 900 GB of that for 12 months.");
    expect(askerText({ ...data, people: [{ ...person, you: true, quietBytes: 0 }] }, "u2")).toBe("Your titles use 2.4 TB.");
    for (const [d, key] of [[null, "u2"], [data, "u3"], [data, undefined], [{ ...data, unread: ["movie"] }, "u2"], [{ ...data, problem: "requests-unread" }, "u2"]] as const) {
      expect(askerText(d as SpacePeople | null, key)).toBeNull();
    }
  });
});
