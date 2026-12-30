import { describe, it, expect } from "vitest";
import { findLink, parseFind, targetKey } from "@/components/space/findLink";
import { parseFilter } from "@/components/space/FilterSentence";
import { compareScore, fileText, listNotes, orderChoices } from "@/components/space/optimizeText";
import type { CheckedRelease } from "@/lib/media/checkedReleaseTypes";
import type { FileFacts } from "@/lib/media/fileFactTypes";
import type { Release } from "@/lib/media/releaseTypes";

const release = (index: number, score: number, size: number) => ({ index, customFormatScore: score, size }) as Release;
const check = (index: number, more: Partial<CheckedRelease> = {}) => ({ index, allowed: true, gains: [], ...more }) as unknown as CheckedRelease;

describe("the order of the releases", () => {
  it("puts the highest allowed score first", () => {
    const { allowed, refused } = orderChoices(
      [release(0, 100, 5), release(1, 900, 5), release(2, 500, 5)],
      [check(0), check(1, { allowed: false }), check(2)],
    );
    expect(allowed.map((c) => c.release.index)).toEqual([2, 0]);
    expect(refused.map((c) => c.release.index)).toEqual([1]);
  });

  it("on equal scores prefers one that gains something, then the smaller one", () => {
    const releases = [release(0, 100, 9), release(1, 100, 5), release(2, 100, 7)];
    expect(orderChoices(releases, [check(0), check(1), check(2, { gains: ["Atmos"] })]).allowed.map((c) => c.release.index)).toEqual([2, 1, 0]);
  });

  it("never lets a gain beat the score", () => {
    const { allowed } = orderChoices([release(0, 101, 9), release(1, 100, 5)], [check(0), check(1, { gains: ["Dolby Vision"] })]);
    expect(allowed[0].release.index).toBe(0);
  });
});

describe("how a score compares", () => {
  it("says the highest, lower, higher or the same", () => {
    expect(compareScore(8350, 8350, 7300)).toMatchObject({ label: "Highest score", line: "Score 8,350, the highest", lower: false });
    expect(compareScore(7150, 8350, 7300)).toMatchObject({ label: "Lower score than now", line: "Score 7,150, lower than now", lower: true });
    expect(compareScore(7500, 8350, 7300).label).toBe("Higher score than now");
    expect(compareScore(7300, 8350, 7300).label).toBe("Same score as now");
    expect(compareScore(7000, 7000, 7300).label).toBe("Highest score, lower than now");
    expect(compareScore(7000, 8000, undefined)).toMatchObject({ label: undefined, line: "Score 7,000" });
  });
});

describe("words for a file and the list", () => {
  const facts: FileFacts = {
    resolution: "2160p",
    dolbyVision: true,
    hdr10: true,
    objectSound: "lossless",
    sound: "Dolby TrueHD Atmos",
    audioLanguages: ["English"],
    sizeBytes: 1,
    bitrate: "unknown",
  };

  it("names source, picture and sound, and leaves out what wasn't read", () => {
    expect(fileText(facts, "Bluray-2160p")).toBe("4K Blu-ray, Dolby Vision, Dolby TrueHD Atmos");
    expect(fileText({ ...facts, resolution: "unknown", dolbyVision: false, sound: "unknown", audioLanguages: "unknown" })).toBe("HDR10");
    expect(fileText({ ...facts, resolution: "1080p", dolbyVision: false, hdr10: false, audioLanguages: ["English", "German"] })).toBe(
      "1080p, Dolby TrueHD Atmos, English and German",
    );
  });

  it("says what was left out and what couldn't be read", () => {
    const leftOut = { playing: 1, downloading: 1, reported: 0 };
    expect(listNotes({ kind: "movie", leftOut, unread: ["reported"] })).toEqual([
      "2 large movies aren’t listed: 1 being watched and 1 downloading.",
      "Aerie couldn’t read what was reported as broken, so such titles may be listed.",
    ]);
    expect(listNotes({ kind: "series", leftOut: { playing: 0, downloading: 0, reported: 1 }, unread: [] })).toEqual([
      "1 large series isn’t listed: 1 reported as broken.",
    ]);
    expect(listNotes({ kind: "movie", leftOut: { playing: 0, downloading: 0, reported: 0 }, unread: [] })).toEqual([]);
  });

  it("keeps only the stored choices that exist", () => {
    const fallback = { kind: "movie" as const, minGb: { movie: 40, series: 15 } };
    expect(parseFilter('{"kind":"series","minGb":{"movie":60,"series":7}}', fallback)).toEqual({ kind: "series", minGb: { movie: 60, series: 15 } });
    expect(parseFilter("{broken", fallback)).toEqual(fallback);
    expect(parseFilter(null, fallback)).toEqual(fallback);
  });
});

describe("the link to a title", () => {
  it("names a movie or a season, and reads it back", () => {
    for (const target of [{ kind: "movie", tmdbId: 7 } as const, { kind: "series", tvdbId: 8, season: 0 } as const]) {
      expect(findLink(target)).toBe(`/library/space?tab=optimize&find=${targetKey(target)}`);
      expect(parseFind(targetKey(target))).toEqual(target);
    }
  });

  it("refuses anything else", () => {
    for (const bad of [null, "", "movie:0", "movie:1:2", "series:1", "series:1:x", "show:1"]) expect(parseFind(bad)).toBeNull();
  });
});
