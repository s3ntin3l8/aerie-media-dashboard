// When titles were last watched: the real module against a stubbed Tautulli.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(),
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `http://${id}.lan`, apiKey: "secret-key", insecureTls: false })),
  getServiceSecret: vi.fn(async () => "secret-key"),
  getDeploymentSetting: vi.fn(async () => null),
}));

import { getServiceConfigs } from "@/lib/integrations/registry";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { readWatchHistory, type WatchTitle } from "@/lib/media/watchHistory";
import { notWatchedForAYear, quietSince, type HistoryState } from "@/lib/media/watchTypes";

const seconds = (iso: string) => Date.parse(iso) / 1000;
const START = "2023-01-01T00:00:00.000Z";
const services = (...ids: string[]) =>
  vi.mocked(getServiceConfigs).mockResolvedValue(ids.map((id) => ({ id, active: true })) as never);

let start: unknown[];
let movies: object[];
let total: number | undefined;
let broken = "";
let users: object[];
let libraries: object[];
let plays: Record<string, object[]>;
let playTotal: number | undefined;
const asked: URL[] = [];

beforeEach(() => {
  clearTtlCache();
  asked.length = 0;
  broken = "";
  total = undefined;
  start = [{ date: seconds(START) }];
  users = [{ user_id: 1, is_active: 1, keep_history: 1 }, { user_id: 2, is_active: 0, keep_history: 0 }];
  libraries = [{ section_id: 1, keep_history: 1 }, { section_id: 2, keep_history: 1 }];
  plays = { movie: [], episode: [] };
  playTotal = undefined;
  movies = [
    { rating_key: 1, title: "Played", year: "2020", last_played: seconds("2026-03-01T00:00:00Z") },
    { rating_key: 2, title: "Untouched", year: "2020", last_played: "" },
    { rating_key: 3, title: "Twice There", year: "2020", last_played: seconds("2026-03-01T00:00:00Z") },
    { rating_key: 4, title: "Twice There", year: "2020", last_played: "" },
    { rating_key: 5, title: "Twice Here", year: "2020", last_played: "" },
    { rating_key: 6, title: "Other Year", year: "1990", last_played: "" },
  ];
  services("tautulli");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (input: string) => {
    const url = new URL(input);
    asked.push(url);
    const cmd = url.searchParams.get("cmd");
    if (cmd === broken) return new Response(null, { status: 500 });
    const type = url.searchParams.get("media_type");
    const from = Number(url.searchParams.get("start") ?? 0);
    const data =
      cmd === "get_users"
        ? users
        : cmd === "get_libraries_table"
        ? { data: libraries }
        : cmd === "get_history" && type
        ? { data: plays[type].slice(from, from + 1000), recordsFiltered: playTotal ?? plays[type].length }
        : cmd === "get_history"
        ? { data: start }
        : cmd === "get_libraries"
          ? [{ section_id: 1, section_type: "movie" }, { section_id: 2, section_type: "show" }, { section_id: 3, section_type: "artist" }]
          : url.searchParams.get("section_id") === "1"
            ? { data: movies, recordsFiltered: total }
            : { data: [{ rating_key: 9, title: "The Show", year: 2021, last_played: seconds("2026-05-05T00:00:00Z") }] };
    return Response.json({ response: { result: "success", data } });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const movie = (title: string, year = 2020): WatchTitle => ({ kind: "movie", title, year });
const LIBRARY = [
  movie("Played"),
  movie("Untouched"),
  movie("Twice There"),
  movie("Twice Here"),
  movie("Twice Here"),
  movie("Other Year"),
  movie("Not There"),
  { kind: "series" as const, title: "The Show (2021)", year: 2021 },
];

describe("readWatchHistory", () => {
  it("tells played, never played and unknown apart", async () => {
    const history = await readWatchHistory(LIBRARY);
    expect(history.state).toEqual({ known: true, since: START });
    expect(history.lastPlayed(movie("Played"))).toEqual({ known: true, at: "2026-03-01T00:00:00.000Z" });
    expect(history.lastPlayed(movie("Untouched"))).toEqual({ known: true, at: null });
    expect(history.lastPlayed(LIBRARY[7])).toEqual({ known: true, at: "2026-05-05T00:00:00.000Z" });
    // Two of a name and year on either side, another year, no match and no year.
    for (const title of [movie("Twice There"), movie("Twice Here"), movie("Other Year"), movie("Not There"), { kind: "movie" as const, title: "Played" }]) {
      expect(history.lastPlayed(title)).toEqual({ known: false });
    }
    // The music library is not read.
    expect(asked.filter((u) => u.searchParams.get("cmd") === "get_library_media_info").map((u) => u.searchParams.get("section_id"))).toEqual(["1", "2"]);
  });

  it("reads a section page by page", async () => {
    total = 1500;
    await readWatchHistory(LIBRARY);
    expect(asked.filter((u) => u.searchParams.get("section_id") === "1").map((u) => u.searchParams.get("start"))).toEqual(["0", "1000"]);
  });

  it.each(["get_history", "get_libraries", "get_library_media_info"])("is unavailable when %s fails", async (cmd) => {
    broken = cmd;
    const history = await readWatchHistory(LIBRARY);
    expect(history.state).toEqual({ known: false, why: "unreadable" });
    expect(history.lastPlayed(movie("Untouched"))).toEqual({ known: false });
  });

  it("is unavailable without a start, without Tautulli, and beside Jellyfin", async () => {
    start = [];
    expect((await readWatchHistory(LIBRARY)).state).toEqual({ known: false, why: "unreadable" });
    services("jellyfin");
    expect((await readWatchHistory(LIBRARY)).state).toEqual({ known: false, why: "none" });
    services("tautulli", "jellyfin");
    expect((await readWatchHistory(LIBRARY)).state).toEqual({ known: false, why: "other-server" });
  });
});

describe("not watched for 12 months", () => {
  const NOW = Date.parse("2026-10-15T00:00:00Z");
  const history: HistoryState = { known: true, since: "2024-01-01T00:00:00Z" };
  const played = (at: string | null) => ({ known: true as const, at });
  const old = (last: ReturnType<typeof played>, added?: string, h: HistoryState = history) => notWatchedForAYear(last, added, h, NOW);

  it("counts from the latest of last played, added and the start of the history", () => {
    expect(old(played(null), "2023-05-01")).toBe(true);
    expect(old(played("2026-09-01"), "2023-05-01")).toBe(false);
    // New, never played.
    expect(old(played(null), "2026-09-01")).toBe(false);
    // From before a history that started lately.
    expect(old(played(null), "2023-05-01", { known: true, since: "2026-01-01" })).toBe(false);
    expect(quietSince(played("2025-02-01"), "2023-05-01", history)).toBe(Date.parse("2025-02-01"));
  });

  it("never counts what isn't known", () => {
    expect(notWatchedForAYear({ known: false }, "2020-01-01", history, NOW)).toBe(false);
    expect(old(played(null), "2020-01-01", { known: false, why: "none" })).toBe(false);
    expect(old(played(null), undefined)).toBe(false);
  });
});

describe("plays of the last year", () => {
  const NOW = Date.parse("2026-12-30T00:00:00Z");
  const read = () => readWatchHistory(LIBRARY, { now: NOW });
  const play = (at: string, row: object) => ({ date: seconds(at), ...row });

  it("counts a play under an older rating key, also where the lists can't tell the title apart", async () => {
    plays.movie = [
      play("2026-06-01T00:00:00Z", { title: "Untouched", year: 2020 }),
      play("2026-06-02T00:00:00Z", { title: "Twice There", year: 2020 }),
      play("2026-06-03T00:00:00Z", { title: "Not There" }),
      play("2026-06-04T00:00:00Z", { title: "Other Year", year: 1990 }),
    ];
    plays.episode = [play("2026-07-01T00:00:00Z", { title: "Pilot", grandparent_title: "The Show", year: 2024 })];
    const history = await read();
    expect(history.lastPlayed(movie("Untouched"))).toEqual({ known: true, at: "2026-06-01T00:00:00.000Z" });
    expect(history.lastPlayed(movie("Twice There"))).toEqual({ known: true, at: "2026-06-02T00:00:00.000Z" });
    expect(history.lastPlayed(movie("Not There"))).toEqual({ known: true, at: "2026-06-03T00:00:00.000Z" });
    // Another year is another title.
    expect(history.lastPlayed(movie("Other Year"))).toEqual({ known: false });
    expect(history.lastPlayed({ kind: "series", title: "The Show", year: 2021 })).toEqual({ known: true, at: "2026-07-01T00:00:00.000Z" });
  });

  it("reads Tautulli's escaped titles", async () => {
    movies = [{ rating_key: 1, title: "Tom&#39;s &amp; Co", year: 2020, last_played: "" }];
    plays.movie = [play("2026-06-01T00:00:00Z", { title: "Tom&#x27;s &amp; Co", year: 2020 })];
    const history = await readWatchHistory([movie("Tom's & Co")], { now: NOW });
    expect(history.lastPlayed(movie("Tom's & Co"))).toEqual({ known: true, at: "2026-06-01T00:00:00.000Z" });
  });

  it("asks for a year, ungrouped, with archived people, and every page", async () => {
    plays.movie = Array.from({ length: 1001 }, (_, i) => play("2026-06-01T00:00:00Z", { title: i === 1000 ? "Untouched" : `Film ${i}`, year: 2020 }));
    expect((await read()).lastPlayed(movie("Untouched"))).toMatchObject({ at: "2026-06-01T00:00:00.000Z" });
    const first = asked.find((u) => u.searchParams.get("media_type") === "movie")!.searchParams;
    expect([first.get("after"), first.get("grouping"), first.get("include_archived")]).toEqual(["2025-12-27", "0", "1"]);
  });

  it("is unreadable when a page in the middle comes back short", async () => {
    plays.movie = Array.from({ length: 1500 }, () => play("2026-06-01T00:00:00Z", { title: "x" }));
    // The first page holds one row, so the second can't make up the total.
    const all = plays.movie;
    plays.movie = new Proxy(all, { get: (t, k) => (k === "slice" ? (from: number, to: number) => t.slice(from, from === 0 ? 1 : to) : Reflect.get(t, k)) });
    expect((await read()).state).toEqual({ known: false, why: "unreadable" });
  });

  it.each([
    ["more plays than are read", () => (playTotal = 1_000_000)],
    ["a list that ends early", () => (playTotal = 5)],
  ])("is unreadable with %s", async (_, set) => {
    plays.movie = [play("2026-06-01T00:00:00Z", { title: "x" })];
    set();
    expect((await read()).state).toEqual({ known: false, why: "unreadable" });
  });

  it.each([
    ["a person's history is off", [{ user_id: 3, is_active: 1, keep_history: 0 }]],
    ["it can't be told for a person", [{ user_id: 3, is_active: 1 }]],
    ["nobody is listed", []],
  ])("is incomplete when %s", async (_, list) => {
    users = list;
    const history = await read();
    expect(history.state).toEqual({ known: false, why: "untracked" });
    expect(history.lastPlayed(movie("Untouched"))).toEqual({ known: false });
  });

  it("is unreadable when the people can't be asked", async () => {
    broken = "get_users";
    expect((await read()).state).toEqual({ known: false, why: "unreadable" });
  });

  it.each([
    ["keeps no history", [{ section_id: 1, keep_history: 0 }, { section_id: 2, keep_history: 1 }]],
    ["isn't listed", [{ section_id: 2, keep_history: 1 }]],
  ])("calls the titles of a library that %s unknown", async (_, list) => {
    libraries = list;
    const history = await read();
    expect(history.lastPlayed(movie("Untouched"))).toEqual({ known: false });
    expect(history.lastPlayed({ kind: "series", title: "The Show", year: 2021 })).toMatchObject({ known: true });
  });

  it("reads everything again when asked to", async () => {
    await read();
    asked.length = 0;
    await read();
    expect(asked).toEqual([]);
    users = [{ user_id: 3, is_active: 1, keep_history: 0 }];
    expect((await readWatchHistory(LIBRARY, { now: NOW, fresh: true })).state).toEqual({ known: false, why: "untracked" });
  });
});
