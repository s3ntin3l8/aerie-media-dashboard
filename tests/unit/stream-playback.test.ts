import { describe, it, expect } from "vitest";
import { exactResolution, isConverted, plainResolution, playbackOf } from "@/lib/streams/playback";
import { detailGroups, fmtMbps } from "@/lib/streams/details";
import { scrubForMember } from "@/lib/data/scrub";
import { NO_LEVELS } from "@/lib/auth/sections";
import type { Snapshot } from "@/lib/data/snapshot";
import type { NowPlaying } from "@/lib/types";

const base = { id: "tt-1", title: "Dune", kind: "movie", user: "Ada", src: "plex", device: "iPad", res: "4k", play: "direct", bitrate: "0", codec: "—", pos: 0.5, dur: 100, paused: false } as NowPlaying;
const stream = (over: Partial<NowPlaying> = {}): NowPlaying => ({ ...base, ...over });

const converted = stream({
  play: "transcode", videoDecision: "transcode", audioDecision: "transcode", codec: "HEVC", streamCodec: "H264", streamRes: "1080p",
  dynamicRange: "HDR10", streamDynamicRange: "SDR", framerate: "24p", sourceContainer: "mkv", streamContainer: "mpegts", sourceKbps: 58000,
  bitrate: "8.0", hwTranscode: true, transcodeSpeed: 3.2, transcodeProgress: 40, qualityProfile: "8 Mbps 1080p",
  audioCodec: "TRUEHD", audioLayout: "7.1", streamAudioCodec: "AAC", streamAudioChannels: 2,
  subtitle: { codec: "PGS", burned: true }, product: "Plex for iOS", productVersion: "8.4", platform: "iOS", platformVersion: "26", devicePlatform: "iPad",
  location: "wan", local: false, secure: true, geo: { city: "Lyon", country: "France" }, ipPublic: "203.0.113.24", sessionKbps: 9000,
});

const lines = (s: NowPlaying) => Object.fromEntries(detailGroups(s).map((g) => [g.title, g.rows.map((r) => r.line ?? r.value).filter(Boolean)]));

describe("resolutions", () => {
  it.each([["4k", "2160p", "4K"], ["1080", "1080p", "HD"], ["720p", "720p", "HD"], ["SD", "SD", "SD"], ["480", "480p", "SD"], ["2K", "2K", "HD"], ["2k", "2K", "HD"]])("%s", (res, exact, plain) => {
    expect(exactResolution(res)).toBe(exact);
    expect(plainResolution(res)).toBe(plain);
  });
  it("says nothing for an unknown one", () => {
    for (const res of [undefined, "", "—"]) expect(plainResolution(res)).toBeUndefined();
  });
});

describe("the sentence", () => {
  it.each([
    [stream({ dynamicRange: "Dolby Vision/HDR10" }), "4K Dolby Vision, plays as it is"],
    [stream({ dynamicRange: "HDR10" }), "4K HDR10, plays as it is"],
    [stream({ res: "1080p", dynamicRange: "SDR" }), "HD, plays as it is"],
    [stream({ res: "—" }), "Plays as it is"],
    // Copied: the container changed, the picture is untouched.
    [stream({ videoDecision: "copy", audioDecision: "copy", streamContainer: "mp4" }), "4K, plays as it is"],
    [stream({ play: "transcode", videoDecision: "copy", audioDecision: "transcode" }), "4K picture as it is, sound converted"],
    [converted, "Converted from 4K to HD, limited to 8 Mbps"],
    [stream({ play: "transcode", videoDecision: "transcode", streamRes: "4k", qualityProfile: "Original" }), "Converted, still 4K"],
    [stream({ play: "transcode", videoDecision: "transcode" }), "Converted from 4K"],
    [stream({ play: "transcode", res: "—", streamRes: "720p" }), "Converted to HD"],
    [stream({ play: "transcode", res: "—" }), "Converted"],
    [stream({ kind: "track", res: "—" }), "Plays as it is"],
  ])("%#", (s, text) => {
    expect(playbackOf(s).text).toBe(text);
  });

  it("marks only a re-encoded picture as converted", () => {
    expect(isConverted(converted)).toBe(true);
    expect(isConverted(stream({ play: "transcode", videoDecision: "copy", audioDecision: "transcode" }))).toBe(false);
    expect(isConverted(stream({ kind: "track", play: "transcode" }))).toBe(true);
  });
});

describe("technical details", () => {
  it("shows a converted stream as file → sent", () => {
    expect(lines(converted)).toEqual({
      Picture: ["HEVC 2160p → H264 1080p, 24p", "HDR10 → SDR", "On the GPU, 3.2× speed, 40% ready", "MKV → MPEG-TS, 58 → 8 Mbps"],
      "Sound and subtitles": ["TRUEHD".replace("TRUEHD", "TrueHD") + " 7.1 → AAC 2.0", "PGS subtitles, burned in"],
      Player: ["Plex for iOS 8.4", "iOS 26, iPad", "Quality: 8 Mbps 1080p"].map((v) => (v === "iOS 26, iPad" ? "iOS 26" : v)),
      Connection: ["Internet, encrypted", "Lyon, France", "203.0.113.24", "9 Mbps reserved"],
    });
  });

  it("shows a direct stream at home, without an address", () => {
    const groups = lines(stream({ codec: "HEVC", dynamicRange: "Dolby Vision", sourceContainer: "mkv", bitrate: "22.4", audioCodec: "EAC3", audioChannels: 6, subtitle: null, location: "lan", local: true, secure: true, ipPublic: "203.0.113.1" }));
    expect(groups).toEqual({
      Picture: ["HEVC, 2160p", "Dolby Vision", "MKV, 22 Mbps"],
      "Sound and subtitles": ["EAC3 5.1", "No subtitles"],
      Connection: ["Home network, encrypted"],
    });
  });

  it.each([[{ transcodeSpeed: 0.6 }], [{ transcodeThrottled: true }]])("marks a conversion that can't keep up: %o", (over) => {
    const row = detailGroups(stream({ ...converted, ...over }))[0].rows.find((r) => r.label === "Converting");
    expect(row?.problem).toBe(true);
  });

  it("names the processor", () => {
    expect(lines(stream({ ...converted, hwTranscode: false, transcodeSpeed: undefined, transcodeProgress: undefined })).Picture).toContain("On the processor");
  });

  it("leaves unknown values out, with no dash or zero", () => {
    expect(detailGroups(stream({ res: "—" }))).toEqual([]);
    expect(fmtMbps(0)).toBeUndefined();
    expect(fmtMbps(NaN)).toBeUndefined();
    expect(fmtMbps(0.04)).toBeUndefined();
  });

  it("works with the little an audiobook has", () => {
    expect(lines(stream({ kind: "track", res: "—", audioCodec: "MP3", product: "Audiobookshelf", platform: "Android", subtitle: undefined }))).toEqual({
      "Sound and subtitles": ["MP3"],
      Player: ["Audiobookshelf", "Android"],
    });
  });
});

describe("the snapshot for `streams` read without `system` write", () => {
  const snapshot = { services: [], nowPlaying: [converted], library: [], libraryAll: [], recent: [], recentAll: [], requests: [], upcoming: [], queue: [], downloads: [], storage: [], diskForecasts: [], arrHealth: [], metricsBySource: {}, metricsSource: "prometheus" } as unknown as Snapshot;
  const sent = (system: "read" | "write") =>
    scrubForMember(snapshot, { id: "mia", role: "user", levels: { ...NO_LEVELS, streams: "read", system } }, () => true).nowPlaying[0];

  it("carries the finished sentence and none of the figures", () => {
    const np = sent("read");
    expect(np.playback).toEqual({ converted: true, text: "Converted from 4K to HD, limited to 8 Mbps" });
    expect(playbackOf(np).text).toBe(np.playback!.text);
    expect(JSON.stringify({ ...np, playback: undefined })).not.toMatch(/4k|1080|HEVC|H264|HDR|TRUEHD|PGS|Lyon|203\.0|iOS|8\.4|58000|3\.2/);
    expect(detailGroups(np)).toEqual([{ title: "Connection", rows: [{ label: "Connection", value: "Internet", problem: undefined }] }]);
  });

  it("cuts a name that is an e-mail address", () => {
    const s = { ...snapshot, nowPlaying: [stream({ user: "sam@example.com" })] } as Snapshot;
    expect(scrubForMember(s, { id: "mia", role: "user", levels: { ...NO_LEVELS, streams: "read" } }, () => true).nowPlaying[0].user).toBe("sam");
  });

  it("carries the figures with `system` write", () => {
    expect(sent("write").ipPublic).toBe("203.0.113.24");
  });
});
