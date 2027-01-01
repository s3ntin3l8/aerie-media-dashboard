// The buttons, menu and dialog of the Downloads page, and what they ask the server to do.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { okRegion, render } from "../messages";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import type { DownloadItem, Downloads as Queue } from "@/lib/media/downloadTypes";

const state = vi.hoisted(() => ({ phone: false, levels: {} as object, refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/downloads" }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => state.phone }));
vi.mock("@/components/portal/PortalProvider", () => ({
  usePortal: () => ({ levels: state.levels, role: "admin", user: { role: "admin" }, setModalOpen: vi.fn() }),
}));
vi.mock("@/components/portal/DataProvider", () => ({
  useData: () => ({ services: [{ id: "sonarr", name: "Sonarr" }], visibility: [] }), useSnapshot: (pick: (s: unknown) => unknown) => pick({ services: [{ id: "sonarr", name: "Sonarr" }], visibility: [] }),
  useRefresh: () => state.refresh,
}));
vi.mock("@/app/(portal)/downloads/actions", () => ({
  removeDownload: vi.fn(),
  grabNow: vi.fn(),
  pauseDownload: vi.fn(),
  resumeDownload: vi.fn(),
}));

import { grabNow, pauseDownload, removeDownload, resumeDownload } from "@/app/(portal)/downloads/actions";
import { disableChanges } from "@/lib/offline/guard";
import { Downloads } from "@/components/views/Downloads";
import { OK_MS } from "@/components/portal/MessageProvider";

const item = (title: string, over: Partial<DownloadItem> = {}): DownloadItem => ({
  key: title,
  serviceId: "radarr",
  queueIds: [1],
  title,
  release: `${title}.REL`,
  clientName: "NZBGet",
  pct: 40,
  sizeBytes: 100,
  leftBytes: 60,
  state: "downloading",
  ...over,
});
const stalled = item("Winter", { state: "attention", retryable: true, subtitle: "2019", downloadId: "abc" });
const blocked = item("Hollow", { state: "attention" });
const pack = item("Studies", { serviceId: "sonarr", queueIds: [11, 12], subtitle: "Season 1, 8 episodes", clientName: undefined });
const delayed = item("Tram", { state: "delayed", queueIds: [5] });

const queue: Queue = { items: [stalled, blocked, pack, delayed], sources: [{ id: "radarr", name: "Radarr", ok: true }], importedToday: 0 };
const fetchMock = vi.fn(async () => ({ ok: true, json: async () => queue }));
const tick = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const draw = async () => {
  render(<Downloads />);
  await tick();
};
const button = (name: string) => screen.getByRole("button", { name });
const row = (title: string) => screen.getByRole("heading", { level: 3, name: new RegExp(title) }).closest("li")!;
const openMenu = (name: string) => fireEvent.click(button(`Actions for ${name}`));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
  vi.clearAllMocks();
  state.phone = false;
  state.levels = ADMIN_LEVELS;
  vi.mocked(removeDownload).mockResolvedValue({ ok: true, message: "Removed." });
  vi.mocked(grabNow).mockResolvedValue({ ok: true, message: "Starting it now." });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each([["desktop", false], ["phone", true]])("on a %s", (_, phone) => {
  beforeEach(() => { state.phone = phone; });

  it("offers each download what fits it", async () => {
    await draw();
    expect(within(row("Winter")).getByRole("button", { name: "Try another release" })).toBeInTheDocument();
    expect(within(row("Hollow")).queryByRole("button", { name: "Try another release" })).toBeNull();
    expect(button("Remove Hollow")).toBeInTheDocument();
    expect(within(row("Tram")).getByRole("button", { name: "Start now" })).toBeInTheDocument();
    expect(within(row("Studies")).queryByRole("button", { name: "Start now" })).toBeNull();
    expect(button("Actions for Studies Season 1, 8 episodes")).toHaveAttribute("aria-expanded", "false");
  });

  it("removes through the menu and the dialog", async () => {
    await draw();
    openMenu("Studies Season 1, 8 episodes");
    fireEvent.click(button("Remove"));
    const dialog = within(screen.getByRole("dialog", { name: "Remove Studies?" }));
    expect(dialog.getByText("Season 1, 8 episodes, in Sonarr")).toBeInTheDocument();
    expect(dialog.getByRole("radio", { name: /search again/ })).toBeChecked();
    const fromClient = dialog.getByRole("checkbox", { name: "Also delete it from the download client" });
    expect(fromClient).toBeChecked();
    fireEvent.click(dialog.getByRole("radio", { name: /Just remove it/ }));
    fireEvent.click(fromClient);
    fireEvent.click(dialog.getByRole("button", { name: "Remove" }));
    await tick();
    expect(removeDownload).toHaveBeenCalledWith({
      serviceId: "sonarr",
      queueId: 11,
      shown: { title: "Studies", release: "Studies.REL" },
      mode: "remove",
      deleteFromClient: false,
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(okRegion()).toHaveTextContent("Removed.");
    expect(state.refresh).toHaveBeenCalled();
    await tick(OK_MS);
    expect(okRegion()).toBeEmptyDOMElement();
  });
});

describe("the dialog", () => {
  it("names the client when the person sees it, and Keep sends nothing", async () => {
    await draw();
    fireEvent.click(button("Remove Winter 2019"));
    expect(screen.getByRole("checkbox", { name: "Also delete it from NZBGet" })).toBeInTheDocument();
    fireEvent.click(button("Keep"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(removeDownload).not.toHaveBeenCalled();
  });
});

describe("while an action runs", () => {
  it("try another release blocks and searches, with the row disabled and the list read again", async () => {
    let finish!: (r: { ok: boolean; message: string }) => void;
    vi.mocked(removeDownload).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await draw();
    const reads = fetchMock.mock.calls.length;
    fireEvent.click(button("Try another release"));
    fireEvent.click(button("Try another release"));
    expect(removeDownload).toHaveBeenCalledOnce();
    expect(removeDownload).toHaveBeenCalledWith(expect.objectContaining({ downloadId: "abc", mode: "block-and-search", deleteFromClient: true }));
    expect(row("Winter")).toHaveAttribute("aria-busy", "true");
    // The pressed one shows it and keeps the focus; the rest is off.
    expect(button("Try another release")).toHaveAttribute("aria-busy", "true");
    expect(button("Try another release")).toBeEnabled();
    expect(button("Remove Winter 2019")).toBeDisabled();
    expect(button("Remove Hollow")).toBeEnabled();
    await act(async () => finish({ ok: false, message: "No search." }));
    expect(row("Winter")).not.toHaveAttribute("aria-busy");
    expect(screen.getByRole("alert").textContent).toContain("No search.");
    expect(fetchMock.mock.calls.length).toBeGreaterThan(reads);
  });

  it("starts a delayed one, and says when that couldn't be sent", async () => {
    vi.mocked(grabNow).mockRejectedValue(new Error("offline"));
    await draw();
    fireEvent.click(button("Start now"));
    await tick();
    expect(grabNow).toHaveBeenCalledWith({ serviceId: "radarr", queueId: 5, shown: { title: "Tram", release: "Tram.REL" } });
    expect(screen.getByRole("alert")).toHaveTextContent("That couldn’t be sent. Please try again.");
  });
});

describe("the row menu", () => {
  it("closes on Escape and on a press outside", async () => {
    await draw();
    openMenu("Tram");
    fireEvent.keyDown(document, { key: "a" });
    expect(button("Remove")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    openMenu("Tram");
    fireEvent.pointerDown(button("Remove"));
    expect(button("Remove")).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
  });
});

describe("without downloads write", () => {
  it("has none of the buttons", async () => {
    state.levels = { ...NO_LEVELS, downloads: "read" };
    await draw();
    for (const li of screen.getAllByRole("listitem")) expect(within(li).queryByRole("button")).toBeNull();
  });
});

describe.each([["desktop", false], ["phone", true]])("pause and resume on a %s", (_, phone) => {
  const running = item("Ember", { queueIds: [7], client: { paused: false, pausable: true, speedBps: 10 } });
  const halted = item("Ferry", { queueIds: [8], state: "paused", client: { paused: true, pausable: true } });
  const unmatched = item("Harvest", { queueIds: [9] });
  const finished = item("Kin", { queueIds: [10], state: "importing", client: { paused: false, pausable: false } });
  const items = [running, halted, unmatched, finished];

  beforeEach(() => {
    state.phone = phone;
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ...queue, items }) });
    vi.mocked(pauseDownload).mockResolvedValue({ ok: true, message: "Paused." });
    vi.mocked(resumeDownload).mockResolvedValue({ ok: false, message: "It couldn’t be resumed. Please try again." });
  });
  afterEach(() => { fetchMock.mockResolvedValue({ ok: true, json: async () => queue }); });

  /** The control of a row: an icon button on a desktop, a menu entry on a phone. */
  const control = (title: string, label: string) => {
    if (!phone) return screen.queryByRole("button", { name: `${label} ${title}` });
    openMenu(title);
    return within(row(title)).queryByRole("button", { name: label });
  };

  it("is offered only for a download its client can stop or start", async () => {
    await draw();
    expect(control("Ember", "Pause")).toBeInTheDocument();
    expect(control("Ferry", "Resume")).toBeInTheDocument();
    for (const title of ["Harvest", "Kin"]) {
      expect(control(title, "Pause")).toBeNull();
      expect(control(title, "Resume")).toBeNull();
    }
  });

  it("asks the server by the row, and says how it went", async () => {
    await draw();
    fireEvent.click(control("Ember", "Pause")!);
    await tick();
    expect(pauseDownload).toHaveBeenCalledWith({ serviceId: "radarr", queueId: 7, shown: { title: "Ember", release: "Ember.REL" } });
    expect(within(okRegion()).getByText("Paused.")).toBeInTheDocument();
    fireEvent.click(control("Ferry", "Resume")!);
    await tick();
    expect(resumeDownload).toHaveBeenCalledTimes(1);
    expect(screen.getByText("It couldn’t be resumed. Please try again.")).toBeInTheDocument();
  });

  it("is off while Aerie is unreachable", async () => {
    await draw();
    const restore = disableChanges();
    const button_ = control("Ember", "Pause")!;
    await tick();
    expect(button_).toBeDisabled();
    restore();
    expect(button_).toBeEnabled();
  });

  it("isn't there without downloads write", async () => {
    state.levels = { ...NO_LEVELS, downloads: "read" };
    await draw();
    expect(screen.queryByRole("button", { name: /^(Pause|Resume|Actions for)/ })).toBeNull();
  });
});
