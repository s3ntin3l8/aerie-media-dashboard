import { describe, it, expect } from "vitest";
import { fileWords, seasonSharpness } from "@/lib/media/fileWords";

describe("fileWords", () => {
  it.each([
    [{ resolution: "2160p", dynamicRange: "Dolby Vision", sound: "EAC3 Atmos 5.1" }, "4K, Dolby Vision, Atmos"],
    [{ resolution: "1080p", dynamicRange: "SDR", sound: "DTS-HD MA 5.1" }, "1080p, 5.1"],
    [{ resolution: "2160p", dynamicRange: "HDR10+", sound: "DTS-X 7.1" }, "4K, HDR10+, DTS:X"],
    [{ resolution: "720p", sound: "AAC 2.0" }, "720p, 2.0"],
    [{ dynamicRange: "HDR" }, "HDR"],
  ])("says %o as %s", (file, words) => expect(fileWords(file)).toBe(words));

  it("says nothing when nothing is known", () => {
    expect(fileWords(undefined)).toBeUndefined();
    expect(fileWords({ dynamicRange: "SDR", sound: "AC3" })).toBeUndefined();
  });
});

describe("seasonSharpness", () => {
  it.each([
    [["4K", "4K"], "4K"],
    [["4K", "4K", "4K", "1080p"], "mostly 4K"],
    [["1080p", "1080p", "4K"], "mostly 1080p"],
    [["1080p", "4K"], "4K and 1080p"],
    [["720p", "1080p", "4K"], "4K, 1080p and 720p"],
    [["4K", undefined], "4K"],
  ])("says %o as %s", (values, words) => expect(seasonSharpness(values)).toBe(words));

  it("says nothing without a known one", () => {
    expect(seasonSharpness([])).toBeUndefined();
    expect(seasonSharpness([undefined])).toBeUndefined();
  });
});
