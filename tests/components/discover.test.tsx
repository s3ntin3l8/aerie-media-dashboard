import { resetZone, setZone } from "../zone";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, waitFor, act } from "@testing-library/react";
import React from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels }));
const data = vi.hoisted(() => ({ nowPlaying: [] as unknown[], requests: [] as unknown[], upcoming: [] as unknown[], discover: null as unknown }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ user: { id: "me" }, levels: viewer.levels }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data, useRefresh: () => refresh, useSnapshotTime: () => 0 }));
const sent = vi.hoisted(() => ({ result: { ok: true, message: "", autoApproved: true } }));
vi.mock("@/app/(portal)/admin/actions", () => ({ setQueueSource: vi.fn() }));
vi.mock("@/app/(portal)/announcements/actions", () => ({ createAnnouncement: vi.fn(), updateAnnouncement: vi.fn(), endAnnouncement: vi.fn(), hideAnnouncement: vi.fn() }));
// The dialog has its own tests: here it only shows what it was opened with and reports a result.
vi.mock("@/components/requests/RequestDialog", () => ({
  RequestDialog: ({ target, onSent, onClose }: { target: { tmdbId: number; kind: string }; onSent: (r: unknown) => void; onClose: () => void }) => (
    <div role="dialog" aria-label="request">
      <span data-testid="target">{`${target.kind}-${target.tmdbId}`}</span>
      <button onClick={() => onSent(sent.result)}>send</button>
      <button onClick={onClose}>close</button>
    </div>
  ),
}));

import { Discover } from "@/components/views/Discover";

const soon = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const title = (id: string, over: Record<string, unknown> = {}) => ({ id, title: `Title ${id}`, kind: "movie", year: 2025, rating: 7, state: null, overview: "", ...over });
const feeds: Record<string, unknown> = { "/api/discover/new": [], "/api/discover/watchlist": [] };
const mine = (items: unknown[]) => ({ items, ok: true, linked: true });
const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify(feeds[url] ?? [])));

beforeEach(() => {
  viewer.levels = { ...NO_LEVELS, requests: "write", library: "read" };
  data.nowPlaying = [];
  data.requests = [];
  data.upcoming = [];
  data.discover = null;
  feeds["/api/discover/new"] = [];
  feeds["/api/discover/watchlist"] = [];
  feeds["/api/discover/week"] = [];
  feeds["/api/requests/mine"] = mine([]);
  fetchMock.mockClear();
  refresh.mockClear();
  sent.result = { ok: true, message: "", autoApproved: true };
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const region = (name: string) => screen.queryByRole("region", { name });
const SECTIONS = ["Your requests", "New here", "Coming soon", "Popular right now", "Your watchlist"];

function fill() {
  feeds["/api/requests/mine"] = mine([{ id: "os-1", title: "Asked For", kind: "movie", year: 2025, state: "ready", asked: "1 Jan" }]);
  data.upcoming = [{ id: "s-1", title: "Airing Show", kind: "series", when: soon(3), ep: "S02E09", svc: "s5", monitored: true }];
  data.discover = {
    trending: [title("1", { state: "available", backdrop: "/api/artwork?svc=s4&kind=backdrop&ref=%2Fw.jpg" }), title("2", { state: "processing" }), title("3"), title("4", { kind: "series", state: "partial", episodes: { have: 6, total: 10 } })],
    popularMovies: [],
    popularTv: [],
  };
  feeds["/api/discover/new"] = [{ id: "new-0", title: "Fresh Series", kind: "series", added: soon(-1), episodes: 2 }];
  feeds["/api/discover/watchlist"] = [title("9")];
}

describe("Watched here this week", () => {
  const seen = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `movie-${i}`, title: `Seen ${i}`, kind: "movie", year: 2024, tmdbId: 100 + i }));

  it("sits above Popular right now and links each title that has an id", async () => {
    fill();
    feeds["/api/discover/week"] = [...seen(2), { id: "series-2", title: "No Id", kind: "series" }];
    render(<Discover />);
    await screen.findByRole("link", { name: "Seen 0" });
    const section = region("Watched here this week")!;
    expect(within(section).getByRole("link", { name: "Seen 0" })).toHaveAttribute("href", "/library/movie/100");
    expect(within(section).queryByRole("link", { name: "No Id" })).toBeNull();
    expect(within(section).getAllByText("Movie, 2024")).toHaveLength(2);
    expect(within(section).getByText("Series")).toBeInTheDocument();
    expect(section.compareDocumentPosition(region("Popular right now")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("stays away below three titles", async () => {
    feeds["/api/discover/week"] = seen(2);
    render(<Discover />);
    await act(async () => {});
    expect(region("Watched here this week")).toBeNull();
  });

  it("is not asked for without `library` read", async () => {
    viewer.levels = { ...NO_LEVELS, requests: "write" };
    render(<Discover />);
    await act(async () => {});
    expect(fetchMock.mock.calls.map((c) => c[0])).not.toContain("/api/discover/week");
  });
});

describe("Discover", () => {
  it("shows only the question and the search when there is nothing", async () => {
    render(<Discover />);
    await act(async () => {});
    expect(screen.getByRole("heading", { level: 1, name: "What do you want to watch?" })).toBeInTheDocument();
    expect(screen.getByRole("search")).toBeInTheDocument();
    for (const name of ["You're watching", ...SECTIONS]) expect(region(name)).toBeNull();
  });

  it("puts the person's own stream between the search and their requests", async () => {
    fill();
    data.nowPlaying = [{ id: "s", title: "On Screen", kind: "movie", pos: 0.5, portalUser: "me" }];
    render(<Discover />);
    await screen.findByRole("region", { name: "Your requests" });
    expect(screen.getAllByRole("region").slice(0, 2).map((r) => r.getAttribute("aria-label") ?? r.textContent?.slice(0, 13))).toEqual(["You're watching", "Your requests"]);
  });

  it("shows each section in order when it has something", async () => {
    fill();
    const { container } = render(<Discover />);
    await screen.findByText("2 new episodes");
    await screen.findByRole("region", { name: "Your watchlist" });
    await screen.findByRole("region", { name: "Your requests" });
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(SECTIONS);
    expect(within(region("Your requests")!).getByText("Ready to watch")).toBeInTheDocument();
    expect(within(region("Your requests")!).getByRole("link", { name: "All requests" })).toHaveAttribute("href", "/requests?view=yours");
    expect(within(region("Coming soon")!).getByText("Season 2, episode 9")).toBeInTheDocument();
    const popular = within(region("Popular right now")!);
    expect(popular.getByText("In the library")).toBeInTheDocument();
    expect(popular.getByText("On its way")).toBeInTheDocument();
    expect(popular.getByText("6 of 10 episodes")).toBeInTheDocument();
    expect(popular.getAllByRole("button", { name: /^Request / })).toHaveLength(1);
    expect(container.querySelector(".disc-hero-image")).toHaveAttribute("src", expect.stringContaining("kind=backdrop"));
    // No service or host names on the page.
    expect(container.textContent).not.toMatch(/overseerr|sonarr|radarr|tautulli|plex|jellyfin/i);
  });

  it("shows a sent request's new state without a reload", async () => {
    fill();
    render(<Discover />);
    const popular = () => within(region("Popular right now")!);
    fireEvent.click(popular().getByRole("button", { name: "Request Title 3" }));
    await act(async () => fireEvent.click(screen.getByText("send")));
    expect(screen.getByTestId("target")).toHaveTextContent("movie-3");
    expect(popular().queryByRole("button", { name: "Request Title 3" })).toBeNull();
    expect(popular().getAllByText("On its way")).toHaveLength(2);
    expect(refresh).toHaveBeenCalled();
    await waitFor(() => expect(fetchMock.mock.calls.filter((c) => c[0] === "/api/discover/watchlist")).toHaveLength(2));
  });

  it("keeps the button when the request fails", async () => {
    fill();
    sent.result = { ok: false, message: "no", autoApproved: false };
    render(<Discover />);
    fireEvent.click(screen.getByRole("button", { name: "Request Title 3" }));
    await act(async () => fireEvent.click(screen.getByText("send")));
    expect(screen.getByRole("button", { name: "Request Title 3" })).toBeInTheDocument();
  });

  it("has no Request buttons without `requests` write", async () => {
    fill();
    viewer.levels = { ...NO_LEVELS, requests: "read", library: "read" };
    render(<Discover />);
    await screen.findByRole("region", { name: "Your watchlist" });
    expect(screen.queryByRole("button", { name: /^Request / })).toBeNull();
    expect(screen.getByRole("search")).toBeInTheDocument();
    expect(screen.getByText("See if it’s already here.")).toBeInTheDocument();
  });

  it("keeps the search but hides requests and watchlist without `requests` read", async () => {
    fill();
    viewer.levels = { ...NO_LEVELS, library: "read" };
    render(<Discover />);
    await screen.findByText("2 new episodes");
    expect(screen.getByRole("search")).toBeInTheDocument();
    expect(region("Your requests")).toBeNull();
    expect(region("Your watchlist")).toBeNull();
    expect(fetchMock.mock.calls.map((c) => c[0]).filter((u) => u !== "/api/announcements").sort()).toEqual(["/api/discover/new", "/api/discover/week", "/api/library/leaving"]);
  });

  it("leaves New here and Coming soon out without `library` read", async () => {
    fill();
    viewer.levels = { ...NO_LEVELS, requests: "write" };
    render(<Discover />);
    await screen.findByRole("region", { name: "Your watchlist" });
    expect(region("New here")).toBeNull();
    expect(region("Coming soon")).toBeNull();
    expect(fetchMock.mock.calls.map((c) => c[0]).filter((u) => u !== "/api/announcements")).toEqual(["/api/discover/watchlist", "/api/requests/mine"]);
  });

  it("stays usable when a route fails", async () => {
    viewer.levels = { ...ADMIN_LEVELS };
    fetchMock.mockImplementationOnce(async () => new Response("no", { status: 500 })).mockImplementationOnce(async () => { throw new Error("offline"); });
    render(<Discover />);
    await act(async () => {});
    expect(region("New here")).toBeNull();
    expect(region("Your watchlist")).toBeNull();
  });
});

describe("hydration across timezones", () => {
  afterEach(() => {
    resetZone();
  });

  it.each([
    ["Coming soon on the start page", async () => React.createElement((await import("@/components/views/discover/ComingSoon")).ComingSoon, { upcoming: data.upcoming as never })],
    ["the dashboard's Coming Soon panel", async () => React.createElement((await import("@/components/panels")).UpcomingPanel, {})],
  ])("renders %s on a UTC server and hydrates in Berlin without a mismatch", async (_name, make) => {
    // 23:30 UTC is already the next day in Berlin.
    const late = new Date(Date.now() + 3 * 86_400_000);
    late.setUTCHours(23, 30, 0, 0);
    data.upcoming = [{ id: "s-1", title: "Airing Show", kind: "series", when: late.toISOString(), svc: "s5", monitored: true }];
    const element = await make();
    setZone("UTC");
    const container = document.createElement("div");
    container.innerHTML = renderToString(element);
    document.body.appendChild(container);
    const before = container.textContent;
    setZone("Europe/Berlin");
    const errors: unknown[] = [];
    const root = await act(async () => hydrateRoot(container, element, { onRecoverableError: (e) => errors.push(e) }));
    expect(errors).toEqual([]);
    // After hydration the day is the viewer's own.
    expect(container.textContent).not.toBe(before);
    act(() => root.unmount());
    container.remove();
  });
});

describe("pictures that fail to load", () => {
  it("drops the wide picture and shows a glyph instead of a broken cover", async () => {
    data.discover = { trending: [title("1", { art: "/a.jpg", backdrop: "/w.jpg" })], popularMovies: [], popularTv: [] };
    const { container } = render(<Discover />);
    await act(async () => {});
    for (const img of container.querySelectorAll("img")) fireEvent.error(img);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });
});

describe("the start route", () => {
  it("renders Discover", async () => {
    const { default: StartPage } = await import("@/app/(portal)/page");
    render(<StartPage />);
    await act(async () => {});
    expect(screen.getByRole("heading", { level: 1, name: "What do you want to watch?" })).toBeInTheDocument();
  });
});

describe("Discover — Surprise me", () => {
  it("offers it with `library` read only", async () => {
    const view = render(<Discover />);
    await act(async () => {});
    expect(screen.getByRole("button", { name: "Surprise me" })).toBeTruthy();
    view.unmount();
    viewer.levels = { ...NO_LEVELS, requests: "write" };
    render(<Discover />);
    await act(async () => {});
    expect(screen.queryByRole("button", { name: "Surprise me" })).toBeNull();
  });
});
