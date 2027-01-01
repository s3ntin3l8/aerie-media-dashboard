// The switches and "Search automatically" on a title's page.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, act } from "@testing-library/react";
import { expectFailed, render } from "../messages";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { TitleDetail } from "@/lib/media/titleTypes";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels, phone: false }));
const actions = vi.hoisted(() => ({ setMonitored: vi.fn(), startSearch: vi.fn() }));
vi.mock("@/app/(portal)/library/leaving-actions", () => ({ keepTitle: vi.fn() }));
vi.mock("@/app/(portal)/library/actions", () => actions);
vi.mock("@/app/(portal)/library/follow-actions", () => ({ getFollowStateAction: async () => null }));
// Covered in subtitles.test.tsx.
vi.mock("@/components/title/Subtitles", () => ({ MovieSubtitles: () => null, EpisodeSubtitles: () => null, SeasonSubtitles: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/requests/RequestDialog", () => ({ RequestDialog: () => null }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: viewer.levels }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => ({ services: [] }), useSnapshot: (pick: (s: unknown) => unknown) => pick({ services: [] }) }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => viewer.phone }));

import { TitlePage } from "@/components/views/TitlePage";
import { SEARCH_LIMIT_MS, SEARCH_POLL_MS } from "@/components/title/SearchProvider";

const base: TitleDetail = {
  kind: "movie", tmdbId: 9104, title: "Night Tram", genres: [], releaseDates: {}, serviceId: "radarr", libraryKnown: true,
  library: { monitored: true, sizeBytes: 1, state: "available", file: { audioLanguages: [], subtitles: [] } },
  request: null, history: [], unavailable: [], incomplete: false, links: {},
};
const show: TitleDetail = {
  ...base, kind: "series", tvdbId: 79201, serviceId: "sonarr",
  library: { ...base.library!, seasons: [{ number: 2, monitored: false, episodeFileCount: 1, episodeCount: 1, totalEpisodeCount: 2, sizeBytes: 0 }] },
};

let title = base;
let episodeOn = false;
let commands: (object | number)[] = [];
const fetchMock = vi.fn(async (url: string) => {
  if (url.startsWith("/api/media/episodes")) {
    return Response.json({ ok: true, episodes: [{ season: 2, episode: 3, title: "Low Water", hasFile: false, monitored: episodeOn }] });
  }
  if (url.startsWith("/api/media/command")) {
    const next = commands.length > 1 ? commands.shift()! : (commands[0] ?? { status: "started" });
    return typeof next === "number" ? new Response("{}", { status: next }) : Response.json(next);
  }
  return Response.json(title);
});
const polls = () => fetchMock.mock.calls.filter(([u]) => u.startsWith("/api/media/command")).length;
const hidden = (value: boolean) => {
  Object.defineProperty(document, "hidden", { configurable: true, value });
  document.dispatchEvent(new Event("visibilitychange"));
};
const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  viewer.levels = ADMIN_LEVELS;
  viewer.phone = false;
  title = base;
  episodeOn = false;
  commands = [];
  fetchMock.mockClear();
  actions.setMonitored.mockReset().mockResolvedValue({ ok: true });
  actions.startSearch.mockReset().mockResolvedValue({ ok: true, service: "radarr", commandId: 4 });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Object.defineProperty(document, "hidden", { configurable: true, value: false });
});

async function open(kind: "movie" | "series" = "movie") {
  const view = render(<TitlePage kind={kind} id={kind === "movie" ? 9104 : 79201} />);
  await tick();
  if (kind === "series") {
    fireEvent.click(screen.getByRole("button", { name: /Season 2/ }));
    await tick();
  }
  return view;
}
const switchNamed = (name: string) => screen.getByRole("switch", { name });
const searchButton = () => screen.getByRole("button", { name: /Search automatically|Searching/ });

describe("who sees it", () => {
  it("shows nothing of it with only library read", async () => {
    viewer.levels = { ...NO_LEVELS, library: "read" };
    title = show;
    await open("series");
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("button", { name: /Search/ })).toBeNull();
  });

  it("shows nothing for a title that isn't in the library", async () => {
    title = { ...base, library: null };
    await open();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("button", { name: /Search/ })).toBeNull();
  });
});

describe("Look for better versions", () => {
  it("changes at once and keeps what the next answer says", async () => {
    let finish!: (r: unknown) => void;
    actions.setMonitored.mockReturnValue(new Promise((r) => (finish = r)));
    await open();
    const sw = switchNamed("Look for better versions");
    fireEvent.click(sw);
    fireEvent.click(sw);
    expect(sw.getAttribute("aria-checked")).toBe("false");
    expect(sw.getAttribute("aria-busy")).toBe("true");
    expect(sw.getAttribute("aria-disabled")).toBe("true");
    expect((sw as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText("Saving").getAttribute("aria-live")).toBe("polite");
    expect(actions.setMonitored).toHaveBeenCalledOnce();
    expect(actions.setMonitored).toHaveBeenCalledWith({ kind: "movie", tmdbId: 9104 }, false);
    const before = fetchMock.mock.calls.length;
    // Radarr still says monitored: after the refresh that is what shows.
    await act(async () => finish({ ok: true }));
    await tick();
    expect(fetchMock.mock.calls.length).toBeGreaterThan(before);
    expect(sw.getAttribute("aria-checked")).toBe("true");
    expect(sw.getAttribute("aria-busy")).toBeNull();
  });

  it("moves back with the reason when the change fails", async () => {
    actions.setMonitored.mockResolvedValue({ ok: false, message: "That couldn't be changed." });
    await open();
    fireEvent.click(switchNamed("Look for better versions"));
    await tick();
    expect(switchNamed("Look for better versions").getAttribute("aria-checked")).toBe("true");
    expectFailed("That couldn't be changed.");
  });

  it("moves back when the call itself is lost", async () => {
    actions.setMonitored.mockRejectedValue(new Error("offline"));
    await open();
    fireEvent.click(switchNamed("Look for better versions"));
    await tick();
    expect(switchNamed("Look for better versions").getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("names the season and the episode", async () => {
    title = show;
    viewer.phone = true;
    await open("series");
    fireEvent.click(switchNamed("Look for better versions, Season 2"));
    fireEvent.click(switchNamed("Look for better versions, episode 3"));
    await tick();
    expect(actions.setMonitored.mock.calls).toEqual([
      [{ kind: "series", tvdbId: 79201, season: 2 }, true],
      [{ kind: "series", tvdbId: 79201, season: 2, episodes: [3] }, true],
    ]);
  });
});

describe("Search automatically", () => {
  const press = async () => {
    fireEvent.click(searchButton());
    fireEvent.click(searchButton());
    await tick();
    expect(searchButton()).toHaveAttribute("aria-busy", "true");
    expect(searchButton().textContent).toContain("Search automatically");
    expect(actions.startSearch).toHaveBeenCalledOnce();
  };

  it("says a download started", async () => {
    commands = [{ status: "queued" }, { status: "completed", started: true }];
    await open();
    await press();
    await tick(SEARCH_POLL_MS * 2);
    expect(screen.getByText("A download started.")).toBeTruthy();
    expect(searchButton().textContent).toContain("Search automatically");
    expect(polls()).toBe(2);
  });

  it("looks twice before saying nothing was found", async () => {
    commands = [{ status: "completed", started: false }];
    await open();
    await press();
    await tick(SEARCH_POLL_MS);
    expect(screen.queryByText("Nothing better was found.")).toBeNull();
    await tick(SEARCH_POLL_MS);
    expect(screen.getByText("Nothing better was found.")).toBeTruthy();
  });

  it.each([
    [{ status: "failed", message: "No indexer" }, "The search failed. No indexer"],
    [{ status: "aborted" }, "The search failed."],
    [{ status: "cancelled" }, "The search failed."],
    [{ status: "orphaned" }, "The search failed."],
    [{ status: "completed" }, "The search is done."],
    [404, "Still searching. Look again later."],
  ])("ends on %j", async (answer, text) => {
    commands = [502, answer];
    await open();
    await press();
    await tick(SEARCH_POLL_MS * 2);
    expect(screen.getByText(text)).toBeTruthy();
  });

  it("gives up after five minutes", async () => {
    await open();
    await press();
    await tick(SEARCH_LIMIT_MS + SEARCH_POLL_MS);
    expect(screen.getByText("Still searching. Look again later.")).toBeTruthy();
    const count = polls();
    await tick(SEARCH_POLL_MS * 3);
    expect(polls()).toBe(count);
  });

  it("pauses while the tab is hidden and stops when the page closes", async () => {
    const view = await open();
    await press();
    hidden(true);
    await tick(SEARCH_POLL_MS * 4);
    expect(polls()).toBe(0);
    await act(async () => hidden(false));
    await tick();
    expect(polls()).toBe(1);
    view.unmount();
    await tick(SEARCH_POLL_MS * 4);
    expect(polls()).toBe(1);
  });

  it("waits for nothing when the page closes during a request", async () => {
    const view = await open();
    let answer!: (r: Response) => void;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((r) => (answer = r)));
    await press();
    await tick(SEARCH_POLL_MS);
    view.unmount();
    await act(async () => answer(Response.json({ status: "started" })));
    expect(vi.getTimerCount()).toBe(0);
  });

  it("shows the reason when it couldn't start", async () => {
    actions.startSearch.mockResolvedValue({ ok: false, message: "The search couldn't be started." });
    await open();
    fireEvent.click(searchButton());
    await tick();
    expect(screen.getByRole("alert").textContent).toContain("couldn't be started");
    expect(searchButton().textContent).toContain("Search automatically");
  });

  it("shows the search on the pressed button only, also after the season was closed", async () => {
    title = show;
    await open("series");
    fireEvent.click(screen.getByRole("button", { name: "Search automatically for episode 3" }));
    await tick();
    fireEvent.click(screen.getByRole("button", { name: /Season 2/ }));
    fireEvent.click(screen.getByRole("button", { name: /Season 2/ }));
    await tick();
    expect(screen.getByRole("button", { name: "Search automatically for episode 3" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getAllByText("Searching")).toHaveLength(1);
    expect(actions.startSearch).toHaveBeenCalledWith({ kind: "series", tvdbId: 79201, season: 2, episodes: [3] });
  });
});
