// The words on a title page (lib/media/titleText.ts).
import { describe, it, expect } from "vitest";
import { canAsk, duration, episodeTally, seasonCount, seasonState, seasonTitle, sharpness, timeLeft, titleState, whenText, dateText } from "@/lib/media/titleText";
import type { TitleDetail, TitleLibrary, TitleSeason } from "@/lib/media/titleTypes";

const season = (number: number, have: number, due: number, total = due, monitored = true): TitleSeason => ({
  number, monitored, episodeFileCount: have, episodeCount: due, totalEpisodeCount: total, sizeBytes: 0,
});
const library = (state: TitleLibrary["state"], over: Partial<TitleLibrary> = {}): TitleLibrary => ({ monitored: true, sizeBytes: 0, state, file: null, ...over });
const title = (over: Partial<TitleDetail> = {}): TitleDetail => ({
  kind: "movie", tmdbId: 1, genres: [], releaseDates: {}, serviceId: "radarr", library: null, libraryKnown: true, request: null,
  history: [], unavailable: [], incomplete: false, links: {}, ...over,
});
const request = (status: "pending" | "approved" | "declined" | "failed" | "available" | "processing") => ({ status, own: true });
const file = (resolution?: string) => ({ resolution, audioLanguages: [], subtitles: [] });
const text = (over: Partial<TitleDetail>) => titleState(title(over)).text;

describe("titleState", () => {
  it("says what is here and how sharp", () => {
    expect(text({ library: library("available", { file: file("2160p") }) })).toBe("Ready to watch in 4K");
    expect(text({ library: library("available", { file: file("1080p") }) })).toBe("Ready to watch in 1080p");
    expect(text({ library: library("available") })).toBe("Ready to watch");
  });

  it("counts a series' episodes and says how long a download takes", () => {
    expect(text({ library: library("partial", { seasons: [season(0, 0, 4), season(1, 6, 10)] }) })).toBe("6 of 10 episodes");
    expect(text({ library: library("downloading", { download: { state: "downloading", pct: 5, etaSec: 840, sizeBytes: 1 } }) })).toBe("On its way, 14 minutes left");
    expect(text({ library: library("downloading") })).toBe("On its way");
  });

  it("says where a title that isn't here stands", () => {
    expect(text({})).toBe("Not here yet");
    expect(text({ request: request("pending") })).toBe("Waiting for approval");
    expect(text({ request: request("declined") })).toBe("The request was declined");
    expect(text({ library: library("missing") })).toBe("Not here yet");
    expect(text({ library: library("unmonitored") })).toBe("Not here");
    expect(text({ library: library("missing"), request: request("approved") })).toBe("On its way");
    expect(text({ library: library("missing"), request: request("available") })).toBe("Not here yet");
  });

  it("doesn't claim a title isn't here when nobody could say", () => {
    expect(text({ libraryKnown: false })).toBe("We can’t check the library right now");
    expect(text({ libraryKnown: false, request: request("processing") })).toBe("On its way");
  });
});

describe("canAsk", () => {
  it("offers a request only for a title that certainly isn't here", () => {
    expect(canAsk(title())).toBe(true);
    expect(canAsk(title({ library: library("missing") }))).toBe(true);
    expect(canAsk(title({ request: request("declined") }))).toBe(true);
    expect(canAsk(title({ request: request("pending") }))).toBe(false);
    expect(canAsk(title({ libraryKnown: false }))).toBe(false);
    expect(canAsk(title({ tmdbId: undefined }))).toBe(false);
    expect(canAsk(title({ library: library("partial") }))).toBe(false);
  });
});

describe("small words", () => {
  it("formats times, seasons and dates", () => {
    expect(duration(118)).toBe("1 h 58 min");
    expect(duration(60)).toBe("1 h");
    expect(duration(0)).toBe("0 min");
    expect(timeLeft(undefined)).toBeUndefined();
    expect(timeLeft(30)).toBe("1 minute left");
    expect(timeLeft(3_900)).toBe("1 h 5 min left");
    expect(sharpness(undefined)).toBeUndefined();
    expect(seasonCount([season(0, 0, 1), season(1, 1, 1)])).toBe("1 season");
    expect(seasonCount([season(1, 1, 1), season(2, 1, 1)])).toBe("2 seasons");
    expect(seasonTitle(0)).toBe("Specials");
    expect(episodeTally([season(1, 2, 3, 8, false)])).toEqual({ have: 2, total: 8 });
    expect(dateText(undefined)).toBeUndefined();
    expect(dateText("2025-10-02")).toBe("2 October 2025");
  });

  it("says how a season stands", () => {
    expect(seasonState(season(1, 8, 8)).text).toBe("Ready to watch");
    expect(seasonState(season(1, 3, 8)).text).toBe("3 of 8 episodes");
    expect(seasonState(season(1, 0, 0, 8)).text).toBe("Not out yet");
    expect(seasonState(season(1, 0, 8)).text).toBe("Not here");
  });

  it("dates an event as today, yesterday or a day", () => {
    const now = new Date("2026-10-15T12:00:00");
    expect(whenText("2026-10-15T09:05:00", now)).toBe("Today 09:05");
    expect(whenText("2026-10-14T21:12:00", now)).toBe("Yesterday 21:12");
    expect(whenText("2026-10-01T09:00:00", now)).toBe("1 October 2026");
    expect(whenText("", now)).toBe("");
  });
});
