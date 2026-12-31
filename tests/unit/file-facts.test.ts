import { describe, it, expect } from "vitest";
import { checkReplacement, currentFacts, languagesOf, languageTexts, mergeFacts, releaseFacts, type MediaFile, type ReleaseInput } from "@/lib/media/fileFacts";
import type { LanguageWarning } from "@/lib/media/fileFactTypes";

const GiB = 1024 ** 3;
const HOURS2 = 7200;

const file = (gib: number, type: string, audioCodec: string, audioLanguages: string, resolution = "3840x2160", runTime = "2:00:00"): MediaFile => ({
  size: gib * GiB,
  mediaInfo: { resolution, videoDynamicRange: type ? "HDR" : "", videoDynamicRangeType: type, audioCodec, audioLanguages, runTime },
});

const FILES = {
  /** The usual big one: DV, TrueHD Atmos, English. */
  remux: file(62, "DV HDR10", "TrueHD Atmos", "eng", "3840x1600"),
  dtsx: file(70, "HDR10", "DTS-X", "eng"),
  german: file(60, "HDR10", "EAC3 Atmos", "ger/eng"),
  plain: file(45, "", "DTS-HD MA", "eng"),
  hd: file(30, "", "DTS-HD MA", "eng", "1920x800"),
};

const release = (title: string, more: Partial<ReleaseInput> = {}): ReleaseInput => ({
  title,
  quality: "WEBDL-2160p",
  customFormats: [],
  languages: ["English"],
  size: 22 * GiB,
  protocol: "usenet",
  ...more,
});

const bluray = { quality: "Bluray-2160p" };
const GOOD = "The.Far.Quay.2023.2160p.WEB-DL.DV.HDR.DDP5.1.Atmos-KESTREL";

type Row = [string, keyof typeof FILES, ReleaseInput, string[], LanguageWarning?];

const LOSES_DV = "Would lose Dolby Vision";
const NO_FALLBACK = "Dolby Vision without HDR10 for screens that can't show it";
const LOSES_HDR = "Would lose HDR";

const TABLE: Row[] = [
  ["a full replacement", "remux", release(GOOD), []],
  ["TrueHD Atmos to Dolby Digital Plus Atmos", "remux", release("The.Far.Quay.2023.2160p.WEB-DL.DV.HDR10.DDP5.1.Atmos-LOWTIDE"), []],
  ["Atmos without a codec", "remux", release("The.Far.Quay.2023.2160p.WEB-DL.DV.HDR.Atmos-NORTH"), []],
  ["a lost Atmos", "remux", release("The.Far.Quay.2023.2160p.WEB-DL.DV.HDR.DDP5.1-NORTH"), ["Would lose Atmos"]],
  ["sound not named at all", "remux", release("The.Far.Quay.2023.2160p.WEB-DL.DV.HDR-NORTH"), ["Would lose Atmos"]],
  ["TrueHD without Atmos", "remux", release("The.Far.Quay.2023.2160p.UHD.BluRay.DV.TrueHD.7.1.x265-ARDEN", bluray), ["Would lose Atmos"]],
  ["DTS:X to Atmos", "dtsx", release("Ridge.Line.2022.2160p.WEB-DL.HDR.DDP5.1.Atmos-KESTREL"), []],
  ["DTS:X to DTS-HD MA", "dtsx", release("Ridge.Line.2022.2160p.UHD.BluRay.HDR.DTS-HD.MA.5.1-X", bluray), ["Would lose DTS:X"]],
  ["Dolby Vision without a fallback, by name", "remux", release("The.Far.Quay.2023.2160p.WEB-DL.DV.DDP5.1.Atmos-FLUX"), [NO_FALLBACK]],
  ["Dolby Vision profile 5", "remux", release("The.Far.Quay.2023.2160p.WEB-DL.DV.P5.HDR.DDP.Atmos-FLUX"), [NO_FALLBACK]],
  ["Dolby Vision with SDR", "remux", release("The.Far.Quay.2023.2160p.UHD.BluRay.DV.SDR.TrueHD.Atmos-X", bluray), [NO_FALLBACK]],
  ["a custom format saying there is no fallback", "remux", release(GOOD, { customFormats: ["DV (w/o HDR fallback)"] }), [NO_FALLBACK]],
  ["4K Blu-ray remux, DV, no HDR in the name", "remux", release("The.Far.Quay.2023.2160p.UHD.BluRay.REMUX.DV.TrueHD.Atmos-X", { quality: "Remux-2160p" }), []],
  ["4K Blu-ray encode, DV, no HDR in the name", "remux", release("The.Far.Quay.2023.2160p.BluRay.DV.DDP.Atmos.x265-X", bluray), []],
  ["4K disc, DV, no HDR in the name", "remux", release("The.Far.Quay.2023.COMPLETE.UHD.BLURAY.DV.TrueHD.Atmos-X", { quality: "BR-DISK", size: 50 * GiB }), []],
  ["WEB-DL, DV, no HDR in the name", "remux", release("The.Far.Quay.2023.2160p.WEB-DL.DV.DDP5.1.Atmos-X"), [NO_FALLBACK]],
  ["WEBRip, DV, no HDR in the name", "remux", release("The.Far.Quay.2023.2160p.WEBRip.DV.DDP5.1.Atmos-X", { quality: "WEBRip-2160p" }), [NO_FALLBACK]],
  ["unknown source, DV, no HDR in the name", "remux", release("The.Far.Quay.2023.2160p.DV.DDP5.1.Atmos-X", { quality: "Unknown" }), [NO_FALLBACK]],
  ["name says Blu-ray, recognised as WEB-DL", "remux", release("The.Far.Quay.2023.2160p.BluRay.DV.DDP.Atmos-X"), [NO_FALLBACK]],
  ["a hybrid release", "remux", release("The.Far.Quay.2023.Hybrid.2160p.UHD.BluRay.DV.HDR10Plus.TrueHD.Atmos.7.1-ARDEN", bluray), []],
  ["no Dolby Vision", "remux", release("The.Far.Quay.2023.2160p.WEB-DL.HDR.DDP5.1.Atmos-X"), [LOSES_DV]],
  ["HDR10 file, SDR-only name", "german", release("Harbour.2022.GERMAN.DL.2160p.WEB-DL.DDP.Atmos.x265-X", { languages: ["German", "English"] }), [LOSES_HDR]],
  ["a missing language", "german", release("Harbour.2022.2160p.WEB-DL.HDR.DDP5.1.Atmos-X"), [], { lost: ["German"] }],
  ["German.DL with both recognised", "german", release("Harbour.2022.German.DL.2160p.WEB.HDR.DDP.Atmos-X", { languages: ["German", "English"] }), []],
  ["German only, by name", "german", release("Harbour.2022.GERMAN.2160p.WEB.HDR.DDP.Atmos-X", { languages: ["German", "English"] }), [], { lost: ["English"] }],
  ["name and recognised language disagree", "german", release("Harbour.2022.GERMAN.2160p.WEB.HDR.DDP.Atmos-X"), [], { lost: ["German", "English"] }],
  ["MULTi with the languages recognised", "german", release("Harbour.2022.MULTi.2160p.WEB.HDR.DDP.Atmos-X", { languages: ["German", "English"] }), []],
  ["MULTi with nothing recognised", "german", release("Harbour.2022.MULTi.2160p.WEB.HDR.DDP.Atmos-X", { languages: [] }), [], { lost: [], releaseUnknown: true }],
  ["no language anywhere", "remux", release(GOOD, { languages: ["Unknown"] }), [], { lost: [], releaseUnknown: true }],
  ["a language word in the title", "remux", release("The.German.Doctor.2023.2160p.WEB-DL.DV.HDR.DDP.Atmos-X"), []],
  ["German subtitles are not German sound", "german", release("Harbour.2022.2160p.WEB.HDR.DDP.Atmos.GERMAN.SUBBED-X"), [], { lost: ["German"] }],
  ["a lost language and lost Atmos: refused for the Atmos alone", "german", release("Harbour.2022.2160p.WEB-DL.HDR.DDP5.1-X"), ["Would lose Atmos"], { lost: ["German"] }],
  ["name says Atmos is missing, format says Atmos", "remux", release("The.Far.Quay.2023.2160p.WEB-DL.DV.HDR.DD5.1-X", { customFormats: ["DD+ ATMOS"] }), ["Would lose Atmos"]],
  ["name says 1080p, recognised as 4K", "remux", release("The.Far.Quay.2023.1080p.WEB-DL.DV.HDR.DDP.Atmos-X"), ["It's 1080p, not 4K"]],
  ["interlaced is not progressive", "hd", release("Old.Film.1999.1080i.BluRay.x264-X", { quality: "Bluray-1080p", size: 15 * GiB }), ["It's 1080i, not 1080p"]],
  ["no resolution anywhere", "plain", release("The.Far.Quay.2023.WEB-DL.DDP.Atmos-X", { quality: "Unknown" }), ["Doesn't say its resolution"]],
  ["too little saved", "plain", release(GOOD, { size: 40 * GiB }), ["Saves too little: it has to save 10.0 GB"]],
  ["30% is enough for a small file", "hd", release("Old.Film.1999.1080p.BluRay.x264-X", { quality: "Bluray-1080p", size: 21 * GiB }), []],
  ["a low bitrate", "remux", release(GOOD, { size: 8 * GiB }), ["Under 15 Mbit/s on average, too little for 4K"]],
  ["too few seeders", "remux", release(GOOD, { protocol: "torrent", seeders: 4 }), ["Fewer than 5 seeders"]],
  ["seeders not known", "remux", release(GOOD, { protocol: "unknown" }), ["Fewer than 5 seeders"]],
  ["enough seeders", "remux", release(GOOD, { protocol: "torrent", seeders: 5 }), []],
  ["no size", "remux", release(GOOD, { size: 0 }), ["The size isn't known", "The quality of the picture can't be worked out"]],
];

describe("checkReplacement", () => {
  it.each(TABLE)("%s", (_name, current, next, reasons, languages) => {
    expect(checkReplacement(currentFacts([FILES[current]]), next)).toEqual({
      allowed: reasons.length === 0,
      reasons,
      warnings: languages ? languageTexts(languages) : [],
      ...(languages ? { languages } : {}),
    });
  });

  /** A file with these labels and, as Sonarr says it, this many tracks. */
  const tracks = (audioLanguages: string, audioStreamCount?: number) => {
    const base = file(60, "DV HDR10", "TrueHD Atmos", audioLanguages);
    return currentFacts([{ ...base, mediaInfo: { ...base.mediaInfo, audioStreamCount } }]);
  };

  it.each<[string, string, number | undefined, string[], LanguageWarning | undefined]>([
    ["all tracks unlabelled", "und/und", 2, ["English"], { lost: [], currentUnlabelled: true }],
    ["no label at all", "", 1, ["English"], { lost: [], currentUnlabelled: true }],
    ["some unlabelled, as Radarr says it", "eng/und", 2, ["English"], { lost: [], currentUnlabelled: true }],
    ["some unlabelled, as Sonarr says it", "eng", 2, ["English"], { lost: [], currentUnlabelled: true }],
    ["some unlabelled and one lost", "eng/ger/und", 3, ["English"], { lost: ["German"], currentUnlabelled: true }],
    ["unlabelled and a release without a language", "eng/und", 2, [], { lost: [], releaseUnknown: true, currentUnlabelled: true }],
    ["two lost", "eng/ger/fre", 3, ["English"], { lost: ["German", "French"] }],
    ["two tracks of one language", "eng/eng", 2, ["English"], undefined],
    ["no count of the tracks", "eng", undefined, ["English"], undefined],
  ])("warns about the languages: %s", (_name, list, count, languages, expected) => {
    const check = checkReplacement(tracks(list, count), release(GOOD, { languages }));
    expect(check).toMatchObject({ allowed: true, reasons: [] });
    expect(check.languages).toEqual(expected);
    expect(check.warnings).toEqual(expected ? languageTexts(expected) : []);
  });

  it("words each warning, naming every lost language", () => {
    expect(languageTexts({ lost: ["German", "French"], releaseUnknown: true, currentUnlabelled: true })).toEqual([
      "Would lose German and French",
      "The release names no language",
      "Not all current sound has a language, so it can’t be fully compared",
    ]);
    expect(languageTexts({ lost: ["German", "French", "Italian"] })).toEqual(["Would lose German, French and Italian"]);
  });

  it("keeps the languages any of several files has, and that one has a track without", () => {
    const labelled = currentFacts([FILES.german]);
    const none = tracks("", undefined);
    expect(mergeFacts([labelled, none])).toMatchObject({ audioLanguages: ["German", "English"], unlabelledAudio: true });
    expect(mergeFacts([none, none]).audioLanguages).toBe("unknown");
    expect(mergeFacts([labelled, tracks("eng", 2)])).toMatchObject({ unlabelledAudio: true });
    expect(mergeFacts([labelled, labelled]).unlabelledAudio).toBeUndefined();
  });

  it("allows nothing without the current file's details", () => {
    for (const files of [[{ size: GiB }], [], [FILES.remux, { size: GiB }]]) {
      expect(checkReplacement(currentFacts(files), release(GOOD))).toEqual({
        allowed: false,
        reasons: ["The details of the current file can't be read"],
        warnings: [],
      });
    }
  });

  it("refuses when parts of the current file are unknown", () => {
    const vague = currentFacts([{ size: 60 * GiB, mediaInfo: { videoDynamicRange: "HDR" } }]);
    expect(checkReplacement(vague, release(GOOD)).reasons).toEqual([
      "The current resolution can't be read, or differs between files",
      "The current sound can't be read",
      "The quality of the picture can't be worked out",
    ]);
  });

  it("compares a season pack with all current files together", () => {
    const season = currentFacts([
      file(20, "", "AC3", "eng", "3840x2160", "45:00"),
      file(20, "DV HDR10", "TrueHD Atmos", "eng/ger", "3840x2160", "45:00"),
    ]);
    expect(season).toMatchObject({ dolbyVision: true, hdr10: true, objectSound: "lossless", sizeBytes: 40 * GiB, runtimeSeconds: 5400 });
    expect(season.audioLanguages).toEqual(["English", "German"]);
    const check = checkReplacement(season, release("Show.S01.2160p.WEB-DL.DDP5.1-X", { size: 25 * GiB }));
    expect(check.reasons).toEqual([LOSES_DV, LOSES_HDR, "Would lose Atmos"]);
    expect(check.languages).toEqual({ lost: ["German"] });
    const mixed = currentFacts([FILES.remux, FILES.hd]);
    expect(mixed.resolution).toBe("unknown");
    expect(currentFacts([FILES.hd, { size: GiB, mediaInfo: {} }])).toMatchObject({
      runtimeSeconds: "unknown",
      bitrate: "unknown",
      audioLanguages: ["English"],
      unlabelledAudio: true,
      objectSound: "unknown",
    });
  });
});

describe("the facts", () => {
  it("reads a file from its mediaInfo", () => {
    expect(currentFacts([FILES.remux])).toEqual({
      resolution: "2160p",
      dolbyVision: true,
      hdr10: true,
      objectSound: "lossless",
      sound: "Dolby TrueHD Atmos",
      audioLanguages: ["English"],
      sizeBytes: 62 * GiB,
      bitrate: (62 * GiB * 8) / HOURS2,
      runtimeSeconds: HOURS2,
      readable: true,
    });
  });

  it.each([
    ["1280x720", "720p"],
    ["720x576", "576p"],
    ["720x480", "480p"],
    ["", "unknown"],
  ])("takes %s for %s", (resolution, expected) => {
    expect(currentFacts([file(1, "", "AAC", "eng", resolution)]).resolution).toBe(expected);
  });

  it("tells the HDR kinds apart", () => {
    const hdr = (type: string) => currentFacts([file(1, type, "AAC", "eng")]);
    expect(hdr("PQ")).toMatchObject({ dolbyVision: false, hdr10: "unknown" });
    expect(hdr("HLG")).toMatchObject({ dolbyVision: false, hdr10: false });
    expect(hdr("DV")).toMatchObject({ dolbyVision: true, hdr10: false });
    expect(currentFacts([file(1, "", "PCM", "und")])).toMatchObject({ sound: "PCM", objectSound: "none", audioLanguages: "unknown" });
    expect(currentFacts([file(1, "", "", "eng", "1920x1080", "?")])).toMatchObject({ sound: "unknown", runtimeSeconds: "unknown" });
  });

  it("reads a release from its name and what was recognised", () => {
    expect(releaseFacts(release("Film_2020_2160p_WEB-DL", { customFormats: ["DV HDR10", "TrueHD ATMOS", "x265 (no HDR/DV)"] }), "unknown")).toMatchObject({
      resolution: "2160p",
      dolbyVision: true,
      hdr10: false,
      objectSound: "lossless",
      sound: "Dolby TrueHD Atmos",
      bitrate: "unknown",
    });
    expect(releaseFacts(release("Film.4K.HDRip"), HOURS2)).toMatchObject({ resolution: "2160p", hdr10: "unknown", objectSound: "unknown" });
    expect(releaseFacts(release("Film.2020.2160p.DTS-X", { languages: ["Spanish (Latino)"] }), HOURS2)).toMatchObject({ objectSound: "lossless", sound: "DTS:X" });
    expect(releaseFacts(release("Film.2020.German.2160p", { languages: [] }), HOURS2).audioLanguages).toEqual(["German"]);
  });

  it("names languages from their codes", () => {
    expect(languagesOf("eng/ger/und/eng")).toEqual(["English", "German"]);
    expect(languagesOf(undefined)).toEqual([]);
  });
});
