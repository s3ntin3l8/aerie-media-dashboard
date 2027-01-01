// Discover, a title and the search while they load: each with a `fetch` that is held back.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, act, cleanup } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels, phone: false }));
const data = vi.hoisted(() => ({ nowPlaying: [], requests: [], upcoming: [], discover: null, services: [] as unknown[] }));
const setModalOpen = vi.hoisted(() => vi.fn());
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ user: { id: "me" }, levels: viewer.levels, setModalOpen }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data, useSnapshot: (pick: (s: unknown) => unknown) => pick(data), useRefresh: () => vi.fn(), useSnapshotTime: () => 0 }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => viewer.phone }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock("@/app/(portal)/admin/actions", () => ({}));
vi.mock("@/app/(portal)/announcements/actions", () => ({ createAnnouncement: vi.fn(), updateAnnouncement: vi.fn(), endAnnouncement: vi.fn(), hideAnnouncement: vi.fn() }));
vi.mock("@/app/(portal)/library/actions", () => ({ setMonitored: vi.fn(), startSearch: vi.fn() }));
vi.mock("@/app/(portal)/library/leaving-actions", () => ({ keepTitle: vi.fn() }));
vi.mock("@/components/leaving/useLeaving", () => ({ useLeaving: () => ({ data: null, reload: () => {} }) }));
vi.mock("@/components/title/Subtitles", () => ({ MovieSubtitles: () => null, EpisodeSubtitles: () => null, SeasonSubtitles: () => null }));
vi.mock("@/components/requests/RequestDialog", () => ({ RequestDialog: () => null }));

import { Discover } from "@/components/views/Discover";
import { TitlePage } from "@/components/views/TitlePage";
import { Cover } from "@/components/views/discover/Cover";
import { LibraryTile } from "@/components/library/LibraryTile";
import { TitleLink } from "@/components/title/TitleLink";
import { knownTitle } from "@/components/title/known";
import { SEARCH_WAIT_MS } from "@/components/views/discover/useSearch";

interface Held {
  url: string;
  reply: (body: unknown, status?: number) => Promise<void>;
  fail: () => Promise<void>;
}
let held: Held[] = [];
const fetchMock = vi.fn(
  (url: string) =>
    new Promise<Response>((resolve, reject) => {
      held.push({
        url,
        reply: (body, status = 200) => act(async () => resolve(new Response(JSON.stringify(body), { status }))),
        fail: () => act(async () => reject(new Error("offline"))),
      });
    }),
);
const request = (part: string) => held.findLast((h) => h.url.includes(part))!;

const shapes = (el: Element | null) => el?.querySelectorAll(".aerie-skeleton").length ?? 0;
const region = (name: string) => screen.queryByRole("region", { name });
const later = (ms = 150) => act(async () => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  viewer.levels = { ...NO_LEVELS, requests: "write", library: "read" };
  viewer.phone = false;
  held = [];
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const movie = { id: "9", title: "Wanted Film", kind: "movie", year: 2025, rating: 7, state: null, overview: "" };
const seen = [1, 2, 3].map((n) => ({ id: `movie-${n}`, title: `Seen ${n}`, kind: "movie", tmdbId: n }));
const SECTIONS = [
  ["Your requests", "/api/requests/mine", { ok: true, linked: true, items: [{ id: "a", title: "Asked For", kind: "movie", state: "ready", asked: "1 Jan" }] }, { ok: true, linked: true, items: [] }, "Asked For"],
  ["New here", "/api/discover/new", [{ id: "n", title: "Fresh Series", kind: "series", added: "2026-01-01T00:00:00Z" }], [], "Fresh Series"],
  ["Watched here this week", "/api/discover/week", seen, [], "Seen 1"],
  ["Your watchlist", "/api/discover/watchlist", [movie], [], "Wanted Film"],
] as const;

describe.each(SECTIONS)("%s on Discover", (name, url, filled, empty, shown) => {
  it("shows its heading and shapes, then its titles", async () => {
    render(<Discover />);
    // Held unseen at first, so that nothing below moves when they show.
    expect(region(name)).toHaveClass("disc-waiting");
    await later();
    expect(region(name)).not.toHaveClass("disc-waiting");
    expect(shapes(region(name))).toBeGreaterThan(0);
    expect(screen.getByText(`Loading “${name}”`)).toHaveAttribute("role", "status");
    await request(url).reply(filled);
    expect(shapes(region(name))).toBe(0);
    expect(within(region(name)!).getByText(shown)).toBeInTheDocument();
  });

  it("leaves when the answer is empty", async () => {
    render(<Discover />);
    await later();
    await request(url).reply(empty);
    expect(region(name)).toBeNull();
  });

  it.each(["an error", "no connection"])("leaves no shapes behind after %s", async (how) => {
    render(<Discover />);
    await later();
    if (how === "an error") await request(url).reply("no", 500);
    else await request(url).fail();
    expect(region(name)).toBeNull();
    expect(screen.queryByText(`Loading “${name}”`)).toBeNull();
  });
});

describe("Discover search while it runs", () => {
  const type = (value: string) => fireEvent.change(screen.getByRole("searchbox"), { target: { value } });
  const results = () => screen.getByRole("region", { name: "Search results" });

  it("shows result shapes for the first search and keeps the old results during the next", async () => {
    render(<Discover />);
    type("night");
    await later(SEARCH_WAIT_MS);
    expect(shapes(results())).toBeGreaterThan(0);
    await request("q=night").reply([movie]);
    expect(shapes(results())).toBe(0);

    type("night t");
    await later(SEARCH_WAIT_MS);
    // Faded by styles/discover.css while busy.
    expect(results()).toHaveAttribute("aria-busy", "true");
    expect(shapes(results())).toBe(0);
    expect(within(results()).getByText("Wanted Film")).toBeInTheDocument();
  });
});

describe("Surprise me while it picks", () => {
  it("shows a picture placeholder until the suggestion is there", async () => {
    render(<Discover />);
    fireEvent.click(screen.getByRole("button", { name: "Surprise me" }));
    fireEvent.click(screen.getByRole("button", { name: "Movie" }));
    await later();
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector(".surp-picture .aerie-skeleton")).not.toBeNull();
    expect(within(dialog).getByText("Looking for something…")).toHaveAttribute("role", "status");
    await request("surprise").reply({ status: "none" });
    expect(shapes(dialog)).toBe(0);
  });
});

const series = {
  kind: "series", tvdbId: 79201, title: "Harbour", genres: [], history: [], unavailable: [], incomplete: false, links: {}, releaseDates: {}, request: null, serviceId: "sonarr",
  library: { monitored: true, sizeBytes: 1, state: "available", file: null, seasons: [
    { number: 1, monitored: true, episodeFileCount: 3, episodeCount: 3, totalEpisodeCount: 3, sizeBytes: 0 },
    { number: 2, monitored: true, episodeFileCount: 20, episodeCount: 20, totalEpisodeCount: 20, sizeBytes: 0 },
  ] },
};

describe("a title page while it loads", () => {
  it("shows the shape of the page, with Back working", async () => {
    const { container } = render(<TitlePage kind="series" id={1} />);
    await later();
    expect(screen.getByRole("link", { name: /Back/ })).toHaveAttribute("href", "/library");
    expect(screen.getByRole("heading", { level: 2, name: "Seasons" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(shapes(container)).toBeGreaterThan(8);
    expect(screen.getByText("Loading the title")).toHaveAttribute("role", "status");
    await request("/api/media/series/1").reply(series);
    expect(shapes(container)).toBe(0);
    expect(screen.getByRole("heading", { level: 1, name: "Harbour" })).toBeInTheDocument();
  });

  it("keeps the picture's room on a phone", async () => {
    viewer.phone = true;
    const { container } = render(<TitlePage kind="movie" id={2} />);
    await later();
    expect(shapes(container.querySelector(".title-ghost-picture"))).toBe(1);
    expect(screen.getByRole("heading", { level: 2, name: "File" })).toBeInTheDocument();
  });

  it("shows the name and poster of the list it was opened from", async () => {
    viewer.levels = ADMIN_LEVELS;
    render(<TitleLink kind="movie" tmdbId={3} art="/api/artwork?ref=a">Night Tram</TitleLink>);
    fireEvent.click(screen.getByRole("link", { name: "Night Tram" }));
    cleanup();
    // The server sends a title tag; the hook writes only over one.
    document.head.innerHTML = "<title>AERIE</title>";
    const { container } = render(<TitlePage kind="movie" id={3} />);
    expect(screen.getByRole("heading", { level: 1, name: "Night Tram" })).toBeInTheDocument();
    const poster = container.querySelector(".title-ghost-picture img")!;
    expect(poster).toHaveAttribute("src", "/api/artwork?ref=a");
    expect(document.title).toContain("Night Tram");
    fireEvent.error(poster);
    expect(container.querySelector("img")).toBeNull();
  });

  it("learns both from a library tile too", () => {
    render(<LibraryTile entry={{ kind: "series", serviceId: "sonarr", tvdbId: 4, title: "Harbour", sortTitle: "harbour", poster: "/p.jpg", state: "complete" }} phone={false} />);
    fireEvent.click(screen.getByRole("link"));
    expect(knownTitle("/library/series/4")).toEqual({ name: "Harbour", poster: "/p.jpg" });
  });

  it("shows as many rows as an opened season has episodes, at most 8", async () => {
    render(<TitlePage kind="series" id={5} />);
    await request("/api/media/series/5").reply(series);
    for (const [name, rows] of [["Season 1", 3], ["Season 2", 8]] as const) {
      const button = screen.getByRole("button", { name: new RegExp(name) });
      fireEvent.click(button);
      await later();
      const panel = document.getElementById(button.getAttribute("aria-controls")!)!;
      expect(panel.querySelectorAll("li")).toHaveLength(rows);
      await request(`season=${name.slice(-1)}`).reply({ ok: true, episodes: [] });
      expect(shapes(panel)).toBe(0);
    }
  });
});

describe("a season with no episode count", () => {
  it("still keeps one row's room", async () => {
    render(<TitlePage kind="series" id={6} />);
    const season = { ...series.library.seasons[0], totalEpisodeCount: 0 };
    await request("/api/media/series/6").reply({ ...series, library: { ...series.library, seasons: [season] } });
    const button = screen.getByRole("button", { name: /Season 1/ });
    fireEvent.click(button);
    expect(document.getElementById(button.getAttribute("aria-controls")!)!.querySelectorAll("li")).toHaveLength(1);
  });
});

describe("posters fading in", () => {
  const complete = (value: boolean) => vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(value);

  it("hides one until it has loaded", () => {
    complete(false);
    const { container } = render(<Cover art="/a.jpg" kind="movie" />);
    const img = container.querySelector("img")!;
    expect(img).toHaveAttribute("data-waiting");
    fireEvent.load(img);
    expect(img).not.toHaveAttribute("data-waiting");
  });

  it("never hides one the browser already has", () => {
    complete(true);
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(100);
    const { container } = render(<Cover art="/a.jpg" kind="movie" />);
    expect(container.querySelector("img")).not.toHaveAttribute("data-fade");
  });

  it("does the same in the library tile", () => {
    complete(false);
    const { container } = render(<LibraryTile entry={{ kind: "movie", serviceId: "radarr", tmdbId: 1, title: "A", sortTitle: "a", poster: "/p.jpg", state: "complete" }} phone={false} />);
    expect(container.querySelector("img")).toHaveAttribute("data-waiting");
  });
});
