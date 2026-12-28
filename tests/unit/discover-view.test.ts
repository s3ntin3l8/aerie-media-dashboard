import { describe, it, expect, afterEach } from "vitest";
import { comingSoon, newHereLine, ownRequests, popularTitles, requestState, requestSubtitle, titleState } from "@/lib/discoverView";
import { dayOf, fmtDay, formatDay, localToday } from "@/lib/days";
import { groupNewHere } from "@/lib/data/newHere";
import type { DiscoverItem, MediaRequest, RecentItem, UpcomingItem } from "@/lib/types";

const zone = process.env.TZ;
afterEach(() => {
  process.env.TZ = zone;
});

const title = (over: Partial<DiscoverItem> = {}): DiscoverItem => ({ id: "1", title: "A", kind: "movie", year: 2025, rating: 0, state: null, overview: "", ...over });

describe("titleState", () => {
  it.each([
    ["available", "In the library"],
    ["approved", "On its way"],
    ["pending", "On its way"],
    ["processing", "On its way"],
    [null, "Request"],
    ["declined", "Request"],
  ] as const)("says %s as %s", (state, text) => {
    expect(titleState(title({ state })).text).toBe(text);
  });

  it("never calls a partly available series in the library", () => {
    const partial = title({ kind: "series", state: "available", partial: true });
    expect(titleState(partial)).toEqual({ kind: "partial", text: "Partly available" });
    expect(titleState({ ...partial, episodes: { have: 6, total: 10 } }).text).toBe("6 of 10 episodes");
  });

  it("uses the state of a request just sent", () => {
    expect(titleState(title(), "pending").text).toBe("On its way");
  });
});

describe("your requests", () => {
  const req = (id: string, portalUser: string, modified: string): MediaRequest =>
    ({ id, title: id, kind: "movie", year: 2025, user: "1", status: "pending", requested: "", portalUser, modified });

  it("shows up to three of the person's own, most recently changed first", () => {
    const list = [req("old", "me", "2026-01-01T00:00:00Z"), req("theirs", "you", "2026-09-01T00:00:00Z"), req("new", "me", "2026-05-01T00:00:00Z"), req("mid", "me", "2026-03-01T00:00:00Z"), req("older", "me", "2025-01-01T00:00:00Z")];
    expect(ownRequests(list, "me").map((r) => r.id)).toEqual(["new", "mid", "old"]);
  });

  it("says where each one stands in plain words", () => {
    const r = req("a", "me", "");
    const texts = (["available", "approved", "processing", "pending", "declined", "failed"] as const).map((status) => requestState({ ...r, status }).text);
    expect(texts).toEqual(["Ready to watch", "On its way", "On its way", "Waiting for approval", "Declined", "Could not be added"]);
    expect(requestState({ ...r, status: "processing", partial: true, episodes: { have: 2, total: 8 } }).text).toBe("2 of 8 episodes");
  });

  it("names the seasons of a series and the year of a movie", () => {
    const r = req("a", "me", "");
    expect(requestSubtitle(r)).toBe("Movie, 2025");
    expect(requestSubtitle({ ...r, year: 0 })).toBe("Movie");
    expect(requestSubtitle({ ...r, kind: "series" })).toBe("Series");
    expect(requestSubtitle({ ...r, kind: "series", seasons: [1] })).toBe("Season 1");
    expect(requestSubtitle({ ...r, kind: "series", seasons: [1, 2] })).toBe("Seasons 1, 2");
  });
});

describe("popularTitles", () => {
  it("takes trending, else movies and series in turn, else nothing", () => {
    expect(popularTitles(null)).toEqual([]);
    expect(popularTitles({ trending: [title()], popularMovies: [title({ id: "2" })], popularTv: [] }).map((t) => t.id)).toEqual(["1"]);
    const mixed = popularTitles({ trending: [], popularMovies: [title({ id: "m1" }), title({ id: "m2" })], popularTv: [title({ id: "t1" })] });
    expect(mixed.map((t) => t.id)).toEqual(["m1", "t1", "m2"]);
  });
});

describe("comingSoon", () => {
  const up = (over: Partial<UpcomingItem>): UpcomingItem => ({ id: "x", title: "X", kind: "series", when: "2026-10-20T00:00:00Z", svc: "sonarr", monitored: true, ...over });
  const today = Date.UTC(2026, 9, 15);

  it("lists monitored titles that aren't here yet, by date, one per title", () => {
    const list = [
      up({ id: "late", title: "Late", when: "2026-10-30T12:00:00Z" }),
      up({ id: "e1", title: "Kin", when: "2026-10-18T12:00:00Z", ep: "S01E08 · Name" }),
      up({ id: "e2", title: "Kin", when: "2026-10-25T12:00:00Z", ep: "S01E09" }),
      up({ id: "unwatched", title: "U", monitored: false }),
      up({ id: "here", title: "H", hasFile: true }),
      up({ id: "past", title: "P", when: "2026-10-01T12:00:00Z" }),
      up({ id: "far", title: "F", when: "2026-12-30T12:00:00Z" }),
    ];
    const out = comingSoon(list, today);
    expect(out.map((i) => i.id)).toEqual(["e1", "late"]);
    expect(out[0]).toMatchObject({ episode: "Season 1, episode 8", when: "Airs on 18 October" });
  });

  it("names the next release of a movie and never says when it can be watched", () => {
    const movie = up({ kind: "movie", svc: "radarr", inCinemas: "2026-09-01T00:00:00Z", digitalRelease: "2026-10-20T00:00:00Z", when: "2026-10-20T00:00:00Z" });
    expect(comingSoon([movie], today)[0].when).toBe("Digital release 20 October");
    expect(comingSoon([{ ...movie, digitalRelease: undefined, inCinemas: "2026-10-16", when: "2026-10-16" }], today)[0].when).toBe("In cinemas from tomorrow");
    expect(comingSoon([{ ...movie, inCinemas: undefined, digitalRelease: undefined, physicalRelease: undefined, when: "2026-10-15" }], today)[0].when).toBe("Released today");
    expect(comingSoon([{ ...movie, digitalRelease: "2026-09-02T00:00:00Z" }], today)).toEqual([]);
  });

  it("gives the same text before the browser is known, whatever the timezone", () => {
    const list = [
      up({ when: "2026-10-19T23:30:00Z", title: "Air" }),
      up({ kind: "movie", title: "Film", digitalRelease: "2026-10-20T00:00:00Z", when: "2026-10-20T00:00:00Z" }),
    ];
    process.env.TZ = "UTC";
    const server = comingSoon(list, null);
    process.env.TZ = "Europe/Berlin";
    expect(comingSoon(list, null)).toEqual(server);
    // In the browser the air time moves to Berlin's next day; the release date does not move.
    expect(comingSoon(list, today).map((i) => i.when)).toEqual(["Airs on 20 October", "Digital release 20 October"]);
    process.env.TZ = "America/Los_Angeles";
    expect(comingSoon(list, today).map((i) => i.when)).toEqual(["Airs on 19 October", "Digital release 20 October"]);
  });
});

describe("days", () => {
  it("keeps a date-only value on its day in every timezone", () => {
    for (const tz of ["Pacific/Auckland", "America/Los_Angeles"]) {
      process.env.TZ = tz;
      expect(dayOf("2026-10-20")).toBe(Date.UTC(2026, 9, 20));
      expect(dayOf("2026-10-20T00:00:00Z", { calendar: true })).toBe(Date.UTC(2026, 9, 20));
    }
    expect(dayOf("nope")).toBeNull();
    expect(fmtDay("nope")).toBe("");
  });

  it("uses no clock and no timezone for the first render", () => {
    process.env.TZ = "Europe/Berlin";
    expect(fmtDay("2020-09-29T23:30:00Z", { local: false })).toBe("29 Tue");
    expect(formatDay(localToday(new Date(2026, 9, 15, 23)), { day: "numeric" })).toBe("15");
  });
});

describe("new here", () => {
  const item = (over: Partial<RecentItem>): RecentItem => ({ id: "r", title: "Kin", kind: "series", year: 2025, cat: "stream", added: "2026-10-14T10:00:00Z", grain: "episode", ...over });

  it("counts the episodes of one series as one entry, newest first", () => {
    const out = groupNewHere([
      item({ title: "Film", kind: "movie", added: "2026-10-10T10:00:00Z", grain: undefined }),
      item({ added: "2026-10-13T10:00:00Z" }),
      item({ added: "2026-10-14T10:00:00Z" }),
      item({ title: "Song", kind: "track" }),
    ]);
    expect(out.map((i) => [i.title, i.episodes])).toEqual([["Kin", 2], ["Film", undefined]]);
  });

  it("gives no number when a whole season arrived, and keeps to the limit", () => {
    expect(groupNewHere([item({}), item({ grain: "season" })])[0].episodes).toBeUndefined();
    expect(groupNewHere([item({ title: "a" }), item({ title: "b" })], 1)).toHaveLength(1);
  });

  it("says when, or how many episodes", () => {
    process.env.TZ = "UTC";
    const today = Date.UTC(2026, 9, 15);
    const movie = { id: "1", title: "F", kind: "movie" as const, added: "2026-10-15T01:00:00Z" };
    const line = (added: string) => newHereLine({ ...movie, added }, today);
    expect(line("2026-10-15T01:00:00Z")).toBe("Added today");
    expect(line("2026-10-14T01:00:00Z")).toBe("Added yesterday");
    expect(line("2026-10-11T01:00:00Z")).toBe("Added on Sunday");
    expect(line("2026-10-01T01:00:00Z")).toBe("Added 1 October");
    expect(line("bad")).toBe("Added recently");
    const series = { ...movie, kind: "series" as const };
    expect(newHereLine(series, today)).toBe("New episodes");
    expect(newHereLine({ ...series, episodes: 1 }, today)).toBe("1 new episode");
    expect(newHereLine({ ...series, episodes: 2 }, today)).toBe("2 new episodes");
  });
});

describe("comingSoon with several releases ahead", () => {
  it("names the earliest one", () => {
    const today = Date.UTC(2026, 9, 1);
    const [item] = comingSoon([{ id: "r-1", title: "Film", kind: "movie", svc: "radarr", monitored: true, when: "2026-10-20T00:00:00Z", digitalRelease: "2026-10-20T00:00:00Z", inCinemas: "2026-10-05T00:00:00Z" }], today);
    expect(item.when).toBe("In cinemas from 5 October");
  });
});
