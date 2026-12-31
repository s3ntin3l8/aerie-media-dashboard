// The Downloads page, its polling hook, the number on the navigation and the dashboard's link.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { DownloadItem, Downloads as Queue } from "@/lib/media/downloadTypes";

const state = vi.hoisted(() => ({
  phone: false,
  role: "admin",
  levels: {} as object,
  data: {} as Record<string, unknown>,
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/downloads" }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => state.phone }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: state.levels, role: state.role, user: { role: state.role } }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => state.data, useRefresh: () => vi.fn() }));
vi.mock("@/app/(portal)/downloads/actions", () => ({ removeDownload: vi.fn(), grabNow: vi.fn() }));

import { Downloads } from "@/components/views/Downloads";
import { DownloadRow, StuckCard } from "@/components/downloads/DownloadParts";
import { useDownloads, DOWNLOADS_ACTIVE_MS, DOWNLOADS_IDLE_MS } from "@/components/downloads/useDownloads";
import { reportStuck, useStuckCount, STUCK_POLL_MS } from "@/components/downloads/useStuckCount";
import { headline, plainProblem, progressText, shortQuality, timeLeft } from "@/components/downloads/text";
import { DownloadsLink } from "@/components/panels/DownloadsLink";
import { useNavSections } from "@/components/portal/useShellNav";

const item = (title: string, over: Partial<DownloadItem> = {}): DownloadItem => ({
  key: title,
  serviceId: "radarr",
  queueIds: [1],
  title,
  release: `${title.replace(/ /g, ".")}.2160p-DEMO`,
  quality: "WEBDL-2160p",
  clientName: "NZBGet",
  indexer: "Northgate",
  pct: 40,
  sizeBytes: 100,
  leftBytes: 60,
  etaSec: 840,
  state: "downloading",
  ...over,
});
const film = item("Night Tram", { subtitle: "2025" });
const show = item("Harbour Lights", { serviceId: "sonarr", subtitle: "S01E02", state: "paused", etaSec: undefined });
const stuck = item("Winter Signal", { state: "attention", problem: "The download is stalled with no connections" });

const queue = (items: DownloadItem[], over: Partial<Queue> = {}): Queue => ({
  items,
  sources: [
    { id: "radarr", name: "Radarr", ok: true },
    { id: "sonarr", name: "Sonarr", ok: true },
  ],
  importedToday: 9,
  ...over,
});

let answer: Queue | null;
const fetchMock = vi.fn(async (url: string) =>
  url === "/api/downloads/stuck"
    ? { ok: true, json: async () => ({ stuck: 3 }) }
    : { ok: answer !== null, json: async () => answer },
);
const tick = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const hide = (hidden: boolean) => Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
const calls = (url = "/api/downloads") => fetchMock.mock.calls.filter((c) => c[0] === url).length;

const draw = async (next: Queue | null) => {
  answer = next;
  const view = render(<Downloads />);
  await tick();
  return view;
};
const title = () => screen.getByRole("heading", { level: 1 }).textContent;

describe("downloads slowed for a viewer", () => {
  it.each([false, true])("says so only while Aerie has the limit on (phone: %s)", async (phone) => {
    state.phone = phone;
    const view = await draw(queue([film]));
    expect(screen.queryByText("Slower, because someone is watching")).toBeNull();
    view.unmount();
    await draw(queue([film], { slowed: true }));
    expect(screen.getByText("Slower, because someone is watching")).toBeInTheDocument();
  });
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockClear();
  hide(false);
  reportStuck(0);
  state.phone = false;
  state.role = "admin";
  state.levels = ADMIN_LEVELS;
  state.data = { services: [{ id: "radarr", name: "Radarr" }, { id: "sonarr", name: "Sonarr" }], visibility: [], requests: [], nzbgetStatus: null, qbittorrent: null };
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  // Back to the document's own `hidden`.
  delete (document as { hidden?: boolean }).hidden;
});

describe("the headline", () => {
  it.each([
    [[stuck], "One download is stuck."],
    [[stuck, { ...stuck, key: "b" }, film], "Two downloads are stuck."],
    [[film], "One title is on its way."],
    [[film, show, { ...film, key: "c" }], "Three titles are on their way."],
    [[], "Nothing is downloading."],
  ])("says what matters", async (items, expected) => {
    await draw(queue(items));
    expect(title()).toBe(expected);
  });

  it("counts past ten in figures", () => {
    expect(headline(Array.from({ length: 11 }, () => stuck))).toBe("11 downloads are stuck.");
  });
});

describe("the two sections", () => {
  it("shows stuck ones first, in plain words, with the original message on demand", async () => {
    await draw(queue([film, stuck]));
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Stuck", "On their way"]);
    const card = within(screen.getByRole("region", { name: "Stuck" }));
    expect(card.getByText("Nobody is sharing it at the moment, so it has stopped.")).toBeInTheDocument();
    expect(card.getByText("What it says").closest("details")).not.toHaveAttribute("open");
    expect(card.getByText("The download is stalled with no connections")).toBeInTheDocument();
  });

  it("shows quality, progress and time left, with release, client and indexer on demand", async () => {
    await draw(queue([film, show]));
    const way = within(screen.getByRole("region", { name: "On their way" }));
    expect(way.getAllByText("WEBDL-2160p")).toHaveLength(2);
    expect(way.getByRole("progressbar", { name: "Night Tram progress" })).toHaveAttribute("aria-valuenow", "40");
    expect(way.getByText("14 min left")).toBeInTheDocument();
    expect(way.getByText("Paused")).toBeInTheDocument();
    const details = way.getAllByText("Details")[0].closest("details")!;
    expect(details).not.toHaveAttribute("open");
    expect(within(details).getByText("Night.Tram.2160p-DEMO")).toBeInTheDocument();
    expect(within(details).getByText("NZBGet")).toBeInTheDocument();
    expect(within(details).getByText("Northgate")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Night Tram" })).toBeNull();
  });

  it("totals what the listed downloads fetch, and says nothing without a speed", async () => {
    // What a client does besides these isn't counted.
    state.data.qbittorrent = { dlSpeed: 50 * 1_048_576 };
    const with_ = (speedBps: number) => ({ paused: false, pausable: true, speedBps });
    const view = await draw(
      queue([{ ...film, client: with_(1_048_576) }, { ...show, client: with_(2 * 1_048_576) }, stuck]),
    );
    expect(screen.getByText("3.0 MB/s")).toBeInTheDocument();
    expect(screen.getByText("1 downloading, 9 finished today")).toBeInTheDocument();
    view.unmount();
    await draw(queue([film]));
    expect(screen.queryByText(/MB\/s/)).toBeNull();
  });

  it("uses cards on a phone, with a short quality and the speed by the list", async () => {
    state.phone = true;
    const { container } = await draw(queue([{ ...film, client: { paused: false, pausable: true, speedBps: 1_048_576 } }, stuck]));
    expect(container.querySelector(".aerie-dl")).toHaveAttribute("data-phone", "true");
    expect(screen.getByText("4K")).toBeInTheDocument();
    expect(screen.getByText("1.0 MB/s")).toBeInTheDocument();
    expect(screen.queryByText("Progress")).toBeNull();
    expect(screen.queryByText(/finished today/)).toBeNull();
  });

  it("uses rows with column names on a desktop", async () => {
    const { container } = await draw(queue([film]));
    expect(container.querySelector(".aerie-dl")).not.toHaveAttribute("data-phone");
    expect(screen.getByText("Progress")).toBeInTheDocument();
  });
});

describe("a download without a quality", () => {
  it("keeps the column on a desktop and leaves it out on a phone", () => {
    const bare = { ...film, quality: undefined };
    const desktop = render(<ul><DownloadRow item={bare} phone={false} /></ul>);
    expect(desktop.container.querySelector(".aerie-dl-quality")).toBeEmptyDOMElement();
    desktop.unmount();
    const { container } = render(<ul><DownloadRow item={bare} phone /></ul>);
    expect(container.querySelector(".aerie-dl-quality")).toBeNull();
  });
});

describe("the slots for later actions", () => {
  it("renders actions in place, and the menu on a phone only", () => {
    const slots = { actions: <span>act</span>, menu: <span>more</span> };
    const desktop = render(<ul><DownloadRow item={film} phone={false} {...slots} /><StuckCard item={stuck} phone={false} {...slots} /></ul>);
    expect(screen.getAllByText("act")).toHaveLength(2);
    expect(screen.queryByText("more")).toBeNull();
    desktop.unmount();
    render(<ul><DownloadRow item={film} phone {...slots} /><StuckCard item={stuck} phone {...slots} /></ul>);
    expect(screen.getAllByText("more")).toHaveLength(2);
  });

  it("has no buttons on a row for someone who may only read", async () => {
    state.levels = { ...NO_LEVELS, downloads: "read" };
    await draw(queue([film, stuck]));
    for (const row of screen.getAllByRole("listitem")) expect(within(row).queryByRole("button")).toBeNull();
  });
});

describe("the filters", () => {
  it("narrows to movies or series", async () => {
    await draw(queue([film, show]));
    fireEvent.click(screen.getByRole("button", { name: "Series" }));
    expect(screen.queryByText("Night Tram", { exact: false, selector: "h3" })).toBeNull();
    expect(screen.getByText("Harbour Lights", { exact: false, selector: "h3" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Series" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Movies" }));
    expect(screen.getByText("Night Tram", { exact: false, selector: "h3" })).toBeInTheDocument();
    expect(screen.queryByText("Harbour Lights", { exact: false, selector: "h3" })).toBeNull();
  });

  it("searches title and release name, and says when nothing matches", async () => {
    await draw(queue([film, show, stuck]));
    const box = screen.getByRole("searchbox");
    fireEvent.change(box, { target: { value: "lights.2160" } });
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(1);
    fireEvent.change(box, { target: { value: "  WINTER " } });
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("Winter Signal");
    fireEvent.change(box, { target: { value: "zzz" } });
    expect(screen.getByText("No download matches the filter.")).toBeInTheDocument();
    expect(title()).toBe("One download is stuck.");
  });
});

describe("a service that didn't answer", () => {
  const down = (id: string, name: string) => queue([film], { sources: [{ id, name, ok: false, error: "could not be reached" }] });

  it("says its downloads are missing and links to it", async () => {
    await draw(down("sonarr", "Sonarr"));
    expect(screen.getByText("Sonarr isn’t responding,")).toBeInTheDocument();
    expect(screen.getByText(/it could not be reached/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Sonarr" })).toHaveAttribute("href", "/s/sonarr");
  });

  it("names and links nothing for a hidden one", async () => {
    state.role = "user";
    state.data.services = [];
    await draw(down("s5", "Series"));
    expect(screen.getByText("The series downloads are missing here right now.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("says nothing can be read when no service answers", async () => {
    await draw(queue([], { sources: [{ id: "s6", name: "Movies", ok: false }] }));
    expect(title()).toBe("Downloads can’t be read right now.");
    expect(screen.queryByText(/shows up here/)).toBeNull();
  });
});

describe("empty states", () => {
  it("is loading until the first answer", () => {
    answer = queue([]);
    render(<Downloads />);
    expect(screen.getByRole("status")).toHaveTextContent("Looking for downloads…");
  });

  it("says so when the first read fails", async () => {
    await draw(null);
    expect(title()).toBe("Downloads can’t be read right now.");
  });

  it("sends an admin to Settings when nothing is configured", async () => {
    await draw(queue([], { sources: [] }));
    expect(title()).toBe("Downloads aren’t set up yet.");
    expect(screen.getByRole("link", { name: "Open Settings" })).toHaveAttribute("href", "/admin");
  });

  it("gives others no link there", async () => {
    state.role = "user";
    await draw(queue([], { sources: [] }));
    expect(screen.getByText("There is nothing to show here yet.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("has an empty queue", async () => {
    await draw(queue([]));
    expect(screen.getByText("What gets downloaded next shows up here.")).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });
});

describe("useDownloads", () => {
  it("reads every 3 s while something downloads and every 12 s otherwise", async () => {
    answer = queue([film]);
    renderHook(() => useDownloads());
    await tick();
    expect(calls()).toBe(1);
    answer = queue([show]);
    await tick(DOWNLOADS_ACTIVE_MS);
    expect(calls()).toBe(2);
    await tick(DOWNLOADS_ACTIVE_MS);
    expect(calls()).toBe(2);
    await tick(DOWNLOADS_IDLE_MS - DOWNLOADS_ACTIVE_MS);
    expect(calls()).toBe(3);
  });

  it("keeps the last good data when a read fails, and reads again on reload", async () => {
    answer = queue([film]);
    const { result } = renderHook(() => useDownloads());
    await tick();
    answer = null;
    await tick(DOWNLOADS_ACTIVE_MS);
    expect(result.current.failed).toBe(true);
    expect(result.current.data?.items).toHaveLength(1);
    answer = queue([]);
    await act(async () => result.current.reload());
    await tick();
    expect(result.current.data?.items).toHaveLength(0);
    expect(result.current.failed).toBe(false);
  });

  it("pauses while the tab is hidden and reads at once when shown", async () => {
    answer = queue([film]);
    renderHook(() => useDownloads());
    await tick();
    hide(true);
    await tick(DOWNLOADS_IDLE_MS * 3);
    expect(calls()).toBe(1);
    hide(false);
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    await tick();
    expect(calls()).toBe(2);
  });
});

describe("the number on the navigation", () => {
  it("is read once a minute, not at all without the level", async () => {
    const none = renderHook(() => useStuckCount(false));
    await tick(STUCK_POLL_MS);
    expect(fetchMock).not.toHaveBeenCalled();
    none.unmount();
    const { result } = renderHook(() => useStuckCount(true));
    await tick();
    expect(result.current).toBe(3);
    await tick(STUCK_POLL_MS);
    expect(calls("/api/downloads/stuck")).toBe(2);
    expect(calls()).toBe(0);
  });

  it("keeps the last number when a read fails", async () => {
    reportStuck(2);
    fetchMock.mockRejectedValueOnce(new Error("down"));
    const { result } = renderHook(() => useStuckCount(true));
    await tick();
    expect(result.current).toBe(2);
  });

  it("follows what the page reads", async () => {
    const { result } = renderHook(() => useStuckCount(true));
    await tick();
    await draw(queue([stuck]));
    expect(result.current).toBe(1);
  });

  it("stands on the Downloads entry, which only the level gives", async () => {
    const { result } = renderHook(() => useNavSections());
    await tick();
    expect(result.current.find((s) => s.id === "downloads")).toMatchObject({ badge: 3, badgeLabel: "stuck" });
    state.levels = { ...NO_LEVELS, requests: "read" } satisfies SectionLevels;
    const without = renderHook(() => useNavSections());
    expect(without.result.current.map((s) => s.id)).toEqual(["home", "requests"]);
  });
});

describe("the dashboard's link", () => {
  it("leads to Downloads for who may read it", () => {
    const view = render(<DownloadsLink />);
    expect(screen.getByRole("link", { name: "Open Downloads" })).toHaveAttribute("href", "/downloads");
    view.unmount();
    state.levels = NO_LEVELS;
    render(<DownloadsLink />);
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("the words", () => {
  it.each([
    ["Not an upgrade for existing episode file(s)", "sonarr", "It’s downloaded, but the copy already here is at least as good."],
    ["Unable to parse file", "sonarr", "It’s downloaded, but it isn’t clear which episode it is."],
    ["Found matching movie via grab history, but release was matched to movie by ID", "s6", "It’s downloaded, but it isn’t clear which movie it is."],
    ["No files found are eligible for import", "radarr", "It finished, but there’s nothing in it to add."],
    ["Not enough free space", "radarr", "There isn’t enough room to save it."],
    ["Access to the path is denied", "radarr", "It can’t be saved because of a file permission."],
    ["Archive is encrypted", "radarr", "The files are locked with a password."],
    ["Unpack failed", "radarr", "The download failed."],
    ["Needs a look by an admin", "s5", "It needs a look from an admin."],
    [undefined, "radarr", "Something went wrong with this download."],
  ] as const)("explains %s", (problem, serviceId, expected) => {
    expect(plainProblem({ problem, serviceId })).toBe(expected);
  });

  it("names the time left and the state", () => {
    expect([timeLeft(20), timeLeft(3600), timeLeft(3900), timeLeft(3 * 86_400)]).toEqual(["Under a minute left", "1 h left", "1 h 5 min left", "3 days left"]);
    expect(progressText({ state: "queued" })).toBe("Waiting to start");
    expect(progressText({ state: "importing" })).toBe("Adding to the library");
    expect(progressText({ state: "downloading" })).toBe("Downloading");
    expect([shortQuality("Bluray-1080p"), shortQuality("SDTV")]).toEqual(["1080p", "SDTV"]);
  });
});
