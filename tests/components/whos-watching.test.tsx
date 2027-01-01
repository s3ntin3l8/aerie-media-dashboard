// Who's watching: the list, the switch, the phone's page for one stream,
// "Earlier today" and the way there from the simple status.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { NowPlaying } from "@/lib/types";

const state = vi.hoisted(() => ({
  phone: false,
  query: "",
  levels: {} as object,
  data: {} as Record<string, unknown>,
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(state.query) }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => state.phone }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: state.levels, role: "user", user: { id: "me" } }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => state.data, useSnapshot: (pick: (s: unknown) => unknown) => pick(state.data), useRefresh: () => vi.fn(), useSnapshotTime: () => Date.now() }));
vi.mock("@/app/(portal)/admin/actions", () => ({}));
vi.mock("@/app/(portal)/streams/actions", () => ({ stopStream: vi.fn() }));

import { Streams } from "@/components/views/Streams";
import { WatchingLink } from "@/components/status/WatchingLink";
import { DETAILS_KEY, setStreamDetails } from "@/components/streams/useDetailsSwitch";

const base = { user: "Ada", src: "plex", device: "Apple TV", res: "4k", play: "direct", bitrate: "18.0", codec: "HEVC", pos: 0.5, dur: 100, paused: false };
const film = { ...base, id: "a", title: "Dune", kind: "movie", year: 2021, local: false, location: "wan", ipPublic: "198.51.100.7", contentRating: "PG-13", genres: ["Drama"] } as NowPlaying;
const episode = { ...base, id: "b", title: "Ledger", kind: "series", season: 3, episode: 2, user: "milo@x", local: true, paused: true } as NowPlaying;
const book = { ...base, id: "c", title: "A Book", kind: "track", ep: "An Author", narrator: "Roy", chapter: { index: 4, count: 30 }, src: "audiobookshelf", res: "—", bitrate: "0" } as NowPlaying;

const now = Math.floor(new Date(2026, 9, 15, 12).getTime() / 1000);
const played = (id: number, over: object) => ({ id, title: "Pilot", kind: "movie", user: "Noah", started: now - 7200, stopped: now - 3600, duration: 3600, watchedStatus: 1, ...over });
const history = [
  played(1, { kind: "episode", grandparentTitle: "Copper", parentMediaIndex: 2, mediaIndex: 8, thumb: "/t" }),
  played(2, { title: "Salt" }),
  played(3, { title: "Yesterday's", stopped: now - 86400 }),
];

const levels = (over: Partial<SectionLevels>) => { state.levels = { ...NO_LEVELS, streams: "read", ...over }; };
const flush = () => act(async () => {});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 15, 12));
  localStorage.clear();
  setStreamDetails(false);
  state.phone = false;
  state.query = "";
  levels({ system: "write" });
  state.data = { nowPlaying: [film, episode], users: [], bandwidth: { totalMbps: 48, wanMbps: 26 } };
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ history }) })));
});
afterEach(() => vi.useRealTimers());

describe("the list", () => {
  it("says who watches what, where, how long still and how it plays", async () => {
    const { container } = render(<Streams />);
    await flush();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Two people are watching.");
    for (const text of ["Movie, 2021", "S03E02", "Apple TV, away", "Apple TV, at home", "50 min left", "Paused, 50 min left", "4K, plays as it is", "48 Mbps", "26 Mbps over the internet"]) {
      expect(container.textContent).toContain(text);
    }
    expect(screen.getByRole("heading", { level: 2, name: /milo/ }).textContent).not.toContain("@");
    expect(screen.getByRole("link", { name: "System" })).toHaveAttribute("href", "/system");
  });

  it("shows an audiobook with its chapter and narrator, and no total it can't know", async () => {
    state.data = { ...state.data, nowPlaying: [book] };
    const { container } = render(<Streams />);
    await flush();
    expect(container.textContent).toContain("An Author, Chapter 4 of 30");
    expect(container.textContent).toContain("Read by Roy");
    expect(container.textContent).not.toContain("over the internet");
    expect(container.textContent).not.toMatch(/0 Mbps/);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("One person is watching.");
  });

  it("says when nobody is watching", async () => {
    state.data = { ...state.data, nowPlaying: [] };
    render(<Streams />);
    await flush();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Nobody is watching.");
  });

  it("has no technical details or switch without `system` write", async () => {
    levels({});
    setStreamDetails(true);
    const { container } = render(<Streams />);
    await flush();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(container.textContent).not.toMatch(/Picture|198\.51|PG-13/);
    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/");
  });
});

describe("the switch", () => {
  it("shows the details under every stream and is remembered on the device", async () => {
    render(<Streams />);
    await flush();
    const toggle = screen.getByRole("switch", { name: "Technical details" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByText("Picture")).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(screen.getAllByText("Picture")).toHaveLength(2);
    expect(screen.getByText("198.51.100.7")).toBeInTheDocument();
    expect(screen.getByText("PG-13 · Drama")).toBeInTheDocument();
    expect(localStorage.getItem(DETAILS_KEY)).toBe("1");
    fireEvent.click(toggle);
    expect(localStorage.getItem(DETAILS_KEY)).toBe("0");
  });

  it("starts on for a link to one stream, and can still be switched off", async () => {
    state.query = "stream=a";
    const replace = vi.spyOn(window.history, "replaceState");
    render(<Streams />);
    await flush();
    const toggle = screen.getByRole("switch");
    expect(toggle).toHaveAttribute("aria-checked", "true");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(replace).toHaveBeenCalledWith(null, "", "/streams");
  });

  it("holds without storage", () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    setStreamDetails(true);
    render(<Streams />);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    spy.mockRestore();
  });
});

describe("phone", () => {
  beforeEach(() => { state.phone = true; });

  it("opens a stream's page by tapping it", async () => {
    render(<Streams />);
    await flush();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByRole("link", { name: /Dune/ })).toHaveAttribute("href", "/streams?stream=a");
  });

  it("keeps the page through a refresh and says when the stream ends", () => {
    state.query = "stream=a";
    const view = render(<Streams />);
    expect(screen.getByText("IP address")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Ada");
    state.data = { ...state.data, nowPlaying: [{ ...film, ipPublic: "198.51.100.9" }] };
    view.rerender(<Streams />);
    expect(screen.getByText("198.51.100.9")).toBeInTheDocument();
    state.data = { ...state.data, nowPlaying: [] };
    view.rerender(<Streams />);
    expect(screen.getByRole("status")).toHaveTextContent("This stream has ended.");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Ada");
    expect(screen.queryByText("IP address")).toBeNull();
    expect(screen.getByRole("link", { name: "Who's watching" })).toHaveAttribute("href", "/streams");
  });

  it("says a link to a stream that is gone has ended", () => {
    state.query = "stream=gone";
    render(<Streams />);
    expect(screen.getByRole("status")).toHaveTextContent("This stream has ended.");
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });

  it("flags a conversion that can't keep up in words", () => {
    state.query = "stream=a";
    state.data = { ...state.data, nowPlaying: [{ ...film, play: "transcode", videoDecision: "transcode", transcodeSpeed: 0.5 }] };
    render(<Streams />);
    expect(screen.getByText("Problem:")).toBeInTheDocument();
  });

  it("opens no page without `system` write", async () => {
    levels({});
    state.query = "stream=a";
    render(<Streams />);
    await flush();
    expect(screen.queryByRole("link", { name: /Dune/ })).toBeNull();
    expect(screen.queryByText("IP address")).toBeNull();
  });
});

describe("earlier today", () => {
  const section = () => screen.getByRole("region", { name: "Earlier today" });

  it("lists what finished today, with the whole history behind Show all", async () => {
    render(<Streams />);
    await flush();
    expect(within(section()).getByText("S02E08")).toBeInTheDocument();
    expect(within(section()).getByText("Salt", { exact: false })).toBeInTheDocument();
    expect(within(section()).queryByText("Yesterday's", { exact: false })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    await flush();
    expect(screen.getByText("Yesterday's")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show less" })).toHaveAttribute("aria-expanded", "true");
  });

  it.each([
    [{ ok: true, json: async () => ({ history: [] }) }, "Nothing has finished today."],
    [{ ok: false, status: 500 }, "Couldn't load what was watched."],
  ])("says so when there is nothing to show", async (response, text) => {
    vi.stubGlobal("fetch", vi.fn(async () => response));
    render(<Streams />);
    await flush();
    expect(within(section()).getByText(text)).toBeInTheDocument();
  });
});

describe("the link in the simple status", () => {
  it.each([
    [[film, episode], "2 people watching"],
    [[film], "1 person watching"],
    [[], "Nobody is watching"],
  ])("gives the number of people and nothing more", (nowPlaying, text) => {
    levels({ system: "read" });
    state.data = { nowPlaying };
    render(<WatchingLink />);
    expect(screen.getByRole("link", { name: text })).toBeInTheDocument();
    expect(screen.getByRole("link").textContent).toBe(`play_circle${text}`);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/streams");
  });

  it.each([{ system: "write" as const }, { streams: "none" as const, system: "read" as const }])("is left out for %o", (over) => {
    levels(over);
    render(<WatchingLink />);
    expect(screen.queryByRole("link")).toBeNull();
  });
});
