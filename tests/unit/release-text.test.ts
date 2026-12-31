// Releases in plain words, their order, the filter, and what is here now.
import { describe, it, expect } from "vitest";
import {
  ageText, currentOf, fileSound, inGroup, matches, plainRelease, qualityText, scoreText, seasonFile, soundText, spokenText, sortReleases,
} from "@/lib/media/releaseText";
import type { Release } from "@/lib/media/releaseTypes";
import type { TitleEpisode } from "@/lib/media/episodeTypes";

const release = (over: Partial<Release> = {}): Release => ({
  index: 0, title: "Night.Tram.2025.2160p.WEB-DL.DDP5.1.Atmos.DV.HEVC-KESTREL", indexer: "Harbour", protocol: "usenet", ageMinutes: 120, size: 100,
  quality: "WEBDL-2160p", customFormats: [], customFormatScore: 0, languages: ["English"], rejected: false, rejections: [], ...over,
});

describe("plainRelease", () => {
  it.each<[Partial<Release>, string]>([
    [{}, "4K WEB-DL, Dolby Vision, Dolby Digital+ Atmos"],
    [{ title: "A.2025.2160p.BluRay.HDR10.TrueHD.Atmos.7.1-X", quality: "Bluray-2160p" }, "4K Blu-ray, HDR10, Dolby TrueHD Atmos"],
    [{ title: "A.2025.UHD.BluRay.REMUX.HDR10+.DTS-HD.MA-X", quality: "Remux-2160p" }, "4K Blu-ray Remux, HDR10+, DTS-HD MA"],
    [{ title: "A.2025.1080p.BluRay.DTS.x264-X", quality: "Bluray-1080p" }, "1080p Blu-ray, DTS"],
    [{ title: "A.S01E02.720p.HDTV.AAC2.0-X", quality: "HDTV-720p" }, "720p HDTV, AAC"],
    [{ title: "A.2025.1080p.WEBRip.DD5.1.HDR-X", quality: "WEBRip-1080p" }, "1080p WEBRip, HDR, Dolby Digital"],
    [{ title: "A.2025.CAM.x264-X", quality: "CAM" }, "Cinema recording"],
    [{ title: "A.2025.1080p.WEB-DL.ITALIAN-X", quality: "WEBDL-1080p", languages: ["Italian"] }, "1080p WEB-DL, Italian"],
    [{ title: "A.2025.1080p.WEB-DL.DL-X", quality: "WEBDL-1080p", languages: ["English", "German"] }, "1080p WEB-DL, English and German"],
    // Radarr couldn't tell the quality: the name does.
    [{ title: "A.2025.1080p.BluRay-X", quality: "Unknown", languages: ["Unknown"] }, "1080p Blu-ray"],
    [{ title: "A-X", quality: "Unknown" }, "Unknown quality"],
    // Custom formats say what the name leaves out.
    [{ title: "A-X", quality: "WEBDL-2160p", customFormats: ["Dolby Vision", "FLAC"] }, "4K WEB-DL, Dolby Vision, FLAC"],
  ])("says %o as %s", (over, words) => {
    expect(plainRelease(release(over))).toBe(words);
  });

  it("has words for qualities, sound, age and score", () => {
    expect(qualityText("Raw-HD")).toBe("Raw-HD");
    expect(qualityText(undefined)).toBeUndefined();
    expect(soundText("Atmos")).toBe("Dolby Atmos");
    expect(soundText("DTS-X 7.1")).toBe("DTS:X");
    expect(soundText("DTS-HD HRA")).toBe("DTS-HD");
    expect(soundText("nothing")).toBeUndefined();
    expect(fileSound("EAC3 Atmos 5.1")).toBe("Dolby Digital+ Atmos 5.1");
    expect(fileSound("Opus 2.0")).toBe("Opus 2.0");
    expect([0, 90, 47 * 60, 3 * 1440, 90 * 1440, 800 * 1440].map(ageText)).toEqual([
      "less than a minute old", "1 hour old", "47 hours old", "3 days old", "3 months old", "2 years old",
    ]);
    expect([8350, 0, -10000].map(scoreText)).toEqual(["+8350", "0", "−10000"]);
  });
});

describe("order and filter", () => {
  const list = [
    release({ index: 0, rejected: true, customFormatScore: 9, size: 3, seeders: 5, protocol: "torrent", ageMinutes: 3 }),
    release({ index: 1, customFormatScore: 1, size: 5, ageMinutes: 1 }),
    release({ index: 2, customFormatScore: 5, size: 1, seeders: 50, protocol: "torrent", ageMinutes: 2, indexer: "Northgate" }),
  ];
  const order = (sort: Parameters<typeof sortReleases>[1]) => sortReleases(list, sort).map((r) => r.index);

  it("puts accepted first, then keeps the order of Radarr or Sonarr", () => {
    expect(order(null)).toEqual([1, 2, 0]);
  });

  it("sorts by score, size, seeders and age; no seeders goes last either way", () => {
    expect(order({ key: "score", up: false })).toEqual([0, 2, 1]);
    expect(order({ key: "size", up: true })).toEqual([2, 0, 1]);
    expect(order({ key: "seeders", up: false })).toEqual([2, 0, 1]);
    expect(order({ key: "seeders", up: true })).toEqual([0, 2, 1]);
    expect(order({ key: "age", up: true })).toEqual([1, 2, 0]);
  });

  it("filters by every word in the plain words, name or indexer, and by group", () => {
    expect(matches(list[2], "dolby northgate")).toBe(true);
    expect(matches(list[1], "dolby northgate")).toBe(false);
    expect(list.filter((r) => inGroup(r, "rejected")).map((r) => r.index)).toEqual([0]);
    expect(list.filter((r) => inGroup(r, "accepted")).map((r) => r.index)).toEqual([1, 2]);
  });
});

describe("what is here now", () => {
  const file = { quality: "WEBDL-1080p", sound: "EAC3 5.1", score: 10, sizeBytes: 2, audioLanguages: [], subtitles: [] };
  const episode = (n: number, over?: object): TitleEpisode => ({ season: 1, episode: n, hasFile: !!over, ...(over ? { file: { ...file, ...over } } : {}) });

  it("takes a file as it is, with its picture and languages", () => {
    expect(currentOf({ ...file, dynamicRange: "Dolby Vision", audioLanguages: ["English", "German"] })).toEqual({
      quality: "WEBDL-1080p", sound: "EAC3 5.1", score: 10, sizeBytes: 2, picture: "Dolby Vision", languages: ["English", "German"],
    });
    expect(currentOf(file).picture).toBeUndefined();
  });

  it("names a season's picture only where all agree, and the languages every file has", () => {
    const german = { dynamicRange: "SDR", audioLanguages: ["English", "German"] };
    expect(seasonFile([episode(1, german), episode(2, { dynamicRange: "SDR", audioLanguages: ["German"] })])).toMatchObject({
      picture: "SDR", languages: ["German"],
    });
    const mixed = seasonFile([episode(1, german), episode(2, { dynamicRange: "HDR10", audioLanguages: [] })]);
    expect(mixed?.picture).toBeUndefined();
    expect(mixed?.languages).toEqual([]);
  });

  it("leaves out unknown languages and English alone", () => {
    expect(spokenText(["English", "German"])).toBe("English and German");
    expect(spokenText(["English", "German", "Italian"])).toBe("English, German and Italian");
    expect(spokenText(["German"])).toBe("German");
    for (const none of [[], ["Unknown"], ["English"], ["English", "Unknown"]]) expect(spokenText(none)).toBeUndefined();
  });

  it("adds up a season's size and says only what every file shares", () => {
    expect(seasonFile([episode(1, {}), episode(2, { quality: "Bluray-1080p", score: 20 }), episode(3)])).toEqual({
      quality: undefined, sound: "EAC3 5.1", score: undefined, sizeBytes: 4, of: "2 of 3 episodes", languages: [],
    });
    expect(seasonFile([episode(1)])).toBeUndefined();
  });
});
