// The Follow button and the list of followed series.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import React from "react";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { TitleDetail } from "@/lib/media/titleTypes";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels }));
const actions = vi.hoisted(() => ({ getFollowStateAction: vi.fn(), followSeriesAction: vi.fn(), unfollowSeriesAction: vi.fn() }));
const push = vi.hoisted(() => ({
  currentSubscription: vi.fn(),
  pushSupported: vi.fn(() => true),
  isIos: vi.fn(() => false),
  isInstalled: vi.fn(() => false),
}));
const server = vi.hoisted(() => ({ followsOf: vi.fn(), librarySeries: vi.fn(), guardPage: vi.fn(async () => ({ id: "ada" })) }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: viewer.levels }) }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => false }));
vi.mock("@/app/(portal)/library/follow-actions", () => actions);
vi.mock("@/components/notifications/pushClient", () => push);
vi.mock("@/lib/follows/store", () => ({ followsOf: server.followsOf }));
vi.mock("@/lib/follows/library", () => ({ librarySeries: server.librarySeries }));
vi.mock("@/lib/auth/pageGuard", () => ({ guardPage: server.guardPage }));

import { titleOriginFor } from "@/lib/embed/origin";
import FollowingPage from "@/app/(portal)/following/page";
import { FollowButton } from "@/components/title/FollowButton";
import { Following } from "@/components/views/Following";

const series = (over: Partial<TitleDetail> = {}) => ({ kind: "series", tvdbId: 700, library: { state: "available" }, ...over }) as TitleDetail;
const button = () => screen.queryByRole("button", { name: /^(.*\s)?Follow(ing)?$/ });
const note = () => screen.getByRole("status");
const click = (name: RegExp | string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

async function open(title = series()) {
  const view = render(<FollowButton title={title} />);
  await act(async () => {});
  await act(async () => {});
  return view;
}

beforeEach(() => {
  viewer.levels = { ...NO_LEVELS, library: "read" };
  actions.getFollowStateAction.mockReset().mockResolvedValue({ following: false, available: true });
  actions.followSeriesAction.mockReset().mockResolvedValue({ ok: true, following: true, deviceReady: true });
  actions.unfollowSeriesAction.mockReset().mockResolvedValue({ ok: true, following: false, deviceReady: false });
  push.currentSubscription.mockReset().mockResolvedValue({ endpoint: "https://push.example.com/me" });
  push.pushSupported.mockReturnValue(true);
  push.isIos.mockReturnValue(false);
  vi.stubGlobal("Notification", { permission: "default" });
});
afterEach(() => vi.unstubAllGlobals());

describe("FollowButton", () => {
  it("follows and unfollows, and says so to assistive technology", async () => {
    await open();
    expect(button()).toHaveAttribute("aria-pressed", "false");
    await click(/Follow$/);
    expect(actions.followSeriesAction).toHaveBeenCalledWith(700, "https://push.example.com/me");
    expect(button()).toHaveAttribute("aria-pressed", "true");
    expect(button()).toHaveTextContent("Following");
    expect(note()).toBeEmptyDOMElement();
    await click(/Following$/);
    expect(actions.unfollowSeriesAction).toHaveBeenCalledWith(700);
    expect(button()).toHaveAttribute("aria-pressed", "false");
  });

  it("offers to turn notifications on when this device hears nothing", async () => {
    push.currentSubscription.mockRejectedValue(new Error("no worker"));
    actions.followSeriesAction.mockResolvedValue({ ok: true, following: true, deviceReady: false });
    await open();
    await click(/Follow$/);
    expect(actions.followSeriesAction).toHaveBeenCalledWith(700, null);
    expect(note()).toHaveTextContent("Notifications are off on this device.");
    expect(screen.getByRole("link", { name: "Turn them on" })).toHaveAttribute("href", "/notifications");
  });

  it.each([
    ["blocked", () => vi.stubGlobal("Notification", { permission: "denied" }), "are blocked on this device"],
    ["unsupported", () => push.pushSupported.mockReturnValue(false), "can't show notifications"],
    ["not installed on an iPhone", () => push.isIos.mockReturnValue(true), "add Aerie to your home screen"],
  ])("says it clearly where the browser is %s", async (_name, arrange, text) => {
    arrange();
    await open();
    await click(/Follow$/);
    expect(actions.followSeriesAction).toHaveBeenCalledWith(700, null);
    expect(note()).toHaveTextContent(text);
  });

  it("shows why it failed and stays as it was", async () => {
    actions.followSeriesAction.mockResolvedValueOnce({ ok: false, message: "This series isn't in the library." }).mockRejectedValueOnce(new Error("offline"));
    await open();
    await click(/Follow$/);
    expect(note()).toHaveTextContent("This series isn't in the library.");
    expect(button()).toHaveAttribute("aria-pressed", "false");
    await click(/Follow$/);
    expect(note()).toHaveTextContent("Please try again.");
  });

  it.each([
    ["a movie", series({ kind: "movie" }), "read"],
    ["a series that isn't in the library", series({ library: null }), "read"],
    ["someone without `library` read", series(), "none"],
  ] as const)("is not there for %s", async (_name, title, level) => {
    viewer.levels = { ...NO_LEVELS, library: level };
    await open(title);
    expect(button()).toBeNull();
    expect(actions.getFollowStateAction).not.toHaveBeenCalled();
  });

  it("is not there when nothing could be told or read, but Following stays undoable", async () => {
    actions.getFollowStateAction.mockResolvedValue({ following: false, available: false });
    (await open()).unmount();
    expect(button()).toBeNull();
    actions.getFollowStateAction.mockResolvedValue(null);
    (await open()).unmount();
    actions.getFollowStateAction.mockRejectedValue(new Error("offline"));
    (await open()).unmount();
    actions.getFollowStateAction.mockResolvedValue({ following: true, available: false });
    await open();
    expect(button()).toHaveTextContent("Following");
  });
});

describe("Following", () => {
  const items = [{ tvdbId: 700, title: "Harbour Lights", year: 2024 }, { tvdbId: 800 }];

  it("lists them with a link each and a way to stop", async () => {
    render(<Following items={items} />);
    expect(screen.getByRole("link", { name: /Harbour Lights/ })).toHaveAttribute("href", "/library/series/700");
    expect(screen.getByRole("link", { name: /can’t be read/ })).toHaveAttribute("href", "/library/series/800");
    fireEvent.click(screen.getByRole("link", { name: /Harbour Lights/ }));
    expect(titleOriginFor("/library/series/700")).not.toBeNull();
    await click("Stop following Harbour Lights");
    expect(actions.unfollowSeriesAction).toHaveBeenCalledWith(700);
    expect(screen.queryByRole("link", { name: /Harbour Lights/ })).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("You no longer follow Harbour Lights.");
    await click(/^Stop following/);
    expect(screen.getByText(/You don’t follow any series/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("You no longer follow that series.");
  });

  it("keeps the row and says why when stopping fails", async () => {
    actions.unfollowSeriesAction.mockResolvedValueOnce({ ok: false, message: "Nope." }).mockRejectedValueOnce(new Error("offline"));
    render(<Following items={items} />);
    await click("Stop following Harbour Lights");
    expect(screen.getByRole("status")).toHaveTextContent("Nope.");
    await click("Stop following Harbour Lights");
    expect(screen.getByRole("status")).toHaveTextContent("Please try again.");
    expect(screen.getByRole("link", { name: /Harbour Lights/ })).toBeInTheDocument();
  });
});

describe("the page", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    server.followsOf.mockReset().mockResolvedValue([{ tvdbId: 800 }, { tvdbId: 700 }]);
    server.librarySeries.mockReset().mockResolvedValue([{ tvdbId: 700, title: "Harbour Lights" }, { tvdbId: 800, title: "Copper Hollow" }]);
  });
  const page = async () => render(await FollowingPage());

  it("needs `library` read and lists only the person's own, by name", async () => {
    await page();
    expect(server.guardPage).toHaveBeenCalledWith("library", "read");
    expect(server.followsOf).toHaveBeenCalledWith("ada");
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["Copper Hollow", "Harbour Lights"]);
  });

  it("stands without names, and reads none for an empty list", async () => {
    server.librarySeries.mockRejectedValue(new Error("down"));
    (await page()).unmount();
    await page();
    expect(screen.getAllByRole("button", { name: /^Stop following/ })).toHaveLength(2);
    server.followsOf.mockResolvedValue([]);
    server.librarySeries.mockClear();
    await page();
    expect(server.librarySeries).not.toHaveBeenCalled();
  });

  it("says so when the list can't be read", async () => {
    server.followsOf.mockRejectedValue(new Error("locked"));
    await page();
    expect(screen.getByRole("alert")).toHaveTextContent("can’t be shown right now");
  });
});
