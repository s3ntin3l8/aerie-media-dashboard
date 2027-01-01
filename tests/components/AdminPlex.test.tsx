import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, waitFor, within, act } from "@testing-library/react";
import { render } from "../messages";
import React from "react";

// Hoisted mock surface for @/app/(portal)/admin/plex-actions. `panel.value` is what
// getPlexPanelData resolves to; each test sets it before rendering.
const h = vi.hoisted(() => {
  const panel = { value: null as unknown };
  const done = (message: string) => vi.fn(async () => ({ ok: true, message }));
  return {
    panel,
    setModalOpen: vi.fn(),
    getPlexPanelData: vi.fn(async () => panel.value),
    scanSectionAction: done("Library scan started"),
    analyzeSectionAction: done("Analysis started"),
    emptyTrashAction: done("Emptying trash"),
    cleanBundlesAction: done("Clean bundles started"),
    optimizeDbAction: done("Database optimization started"),
    runButlerTaskAction: done("Task started"),
  };
});

vi.mock("@/app/(portal)/admin/plex-actions", () => ({
  getPlexPanelData: h.getPlexPanelData,
  scanSectionAction: h.scanSectionAction,
  analyzeSectionAction: h.analyzeSectionAction,
  emptyTrashAction: h.emptyTrashAction,
  cleanBundlesAction: h.cleanBundlesAction,
  optimizeDbAction: h.optimizeDbAction,
  runButlerTaskAction: h.runButlerTaskAction,
}));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ setModalOpen: h.setModalOpen }) }));

import { AdminPlex, SCAN_POLL_MS } from "@/components/views/admin/AdminPlex";

const library = { id: "1", title: "Movies", type: "movie", agent: "", refreshing: false, scannedAt: Math.floor(Date.now() / 1000) - 7200 };
const fullData = (over: Record<string, unknown> = {}) => ({
  configured: true,
  hasToken: true,
  sections: [library],
  tasks: [
    { name: "IntroMarkers", title: "Detect intros", description: "", enabled: true, interval: 3 },
    { name: "Deep", title: "Deep analysis", description: "", enabled: false, interval: 1 },
  ],
  ...over,
});

const flash = vi.fn();
const renderPanel = (isMobile = false) => render(<AdminPlex flash={flash} isMobile={isMobile} />);

// Buttons are disabled while a transition is pending, so wait before clicking.
async function clickReady(name: string | RegExp, role = "button") {
  const btn = await screen.findByRole(role, { name });
  await waitFor(() => expect(btn).not.toBeDisabled());
  fireEvent.click(btn);
}

beforeEach(() => {
  vi.clearAllMocks();
  h.panel.value = fullData();
});
afterEach(() => vi.useRealTimers());

describe.each([["desktop", false], ["phone", true]])("Plex maintenance, %s", (_layout, phone) => {
  const openMenu = async () => {
    if (phone) await clickReady("More for Movies");
  };
  const item = (label: string) => (phone ? clickReady(label, "menuitem") : clickReady(`${label}: Movies`));

  it("says what each library is and when it was scanned, and how often each task runs", async () => {
    renderPanel(phone);
    expect(await screen.findByText("Movies", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText("2 hours ago")).toBeInTheDocument();
    expect(screen.getByText("Every 3 days")).toBeInTheDocument();
    expect(screen.getByText("Turned off in Plex")).toBeInTheDocument();
    expect(screen.queryByText("How often") !== null).toBe(!phone);
  });

  it("Scan is a button; it says what started and reads again", async () => {
    renderPanel(phone);
    await clickReady("Scan: Movies");
    await waitFor(() => expect(h.scanSectionAction).toHaveBeenCalledWith("1"));
    await waitFor(() => expect(flash).toHaveBeenCalledWith("Library scan started", "ok"));
    await waitFor(() => expect(h.getPlexPanelData).toHaveBeenCalledTimes(2));
  });

  it.each([
    ["Refresh details", h.scanSectionAction, ["1", true]],
    ["Analyze", h.analyzeSectionAction, ["1"]],
  ])("%s calls its action without asking", async (label, action, args) => {
    renderPanel(phone);
    await openMenu();
    await item(label);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(action).toHaveBeenCalledWith(...args));
  });

  it.each([
    ["Clean bundles", h.cleanBundlesAction, []],
    [phone ? "Optimize" : "Optimize the database", h.optimizeDbAction, []],
    ["Run now: Detect intros", h.runButlerTaskAction, ["IntroMarkers"]],
  ])("%s calls its action without asking", async (label, action, args) => {
    renderPanel(phone);
    await clickReady(label);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(action).toHaveBeenCalledWith(...args));
  });

  describe.each([
    { label: "Empty trash", title: "Empty the trash of Movies?", args: ["1"], opener: phone ? "More for Movies" : "Empty trash: Movies" },
    { label: "Empty all trash", title: "Empty the trash of every library?", args: [], opener: "Empty all trash" },
  ])("$label", ({ label, title, args, opener }) => {
    const ask = async () => {
      renderPanel(phone);
      const button = await screen.findByRole("button", { name: opener });
      await waitFor(() => expect(button).not.toBeDisabled());
      button.focus();
      if (label === "Empty trash") {
        await openMenu();
        await item(label);
      } else await clickReady(label);
      return screen.getByRole("dialog", { name: title });
    };

    it("asks first, saying which titles go, and runs once confirmed", async () => {
      const dialog = await ask();
      expect(dialog).toHaveTextContent("Titles whose files Plex can’t find right now, for example because a disk is offline, are removed from Plex.");
      expect(h.emptyTrashAction).not.toHaveBeenCalled();
      expect(h.setModalOpen).toHaveBeenLastCalledWith(true);
      fireEvent.click(within(dialog).getByRole("button", { name: label }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await waitFor(() => expect(flash).toHaveBeenCalledWith("Emptying trash", "ok"));
      expect(h.emptyTrashAction).toHaveBeenCalledTimes(1);
      expect(h.emptyTrashAction).toHaveBeenCalledWith(...args);
    });

    it.each(["Cancel", "Escape"])("does nothing after %s", async (way) => {
      const dialog = await ask();
      if (way === "Cancel") fireEvent.click(within(dialog).getByRole("button", { name: way }));
      else fireEvent.keyDown(document, { key: way });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(h.emptyTrashAction).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: opener })).toHaveFocus();
    });
  });
});

describe("a library's menu on a phone", () => {
  it("shows on its button that one of its actions is running", async () => {
    let finish!: (r: { ok: boolean; message: string }) => void;
    h.analyzeSectionAction.mockReturnValue(new Promise((r) => (finish = r)));
    renderPanel(true);
    await clickReady("More for Movies");
    await clickReady("Analyze", "menuitem");
    const more = screen.getByRole("button", { name: "More for Movies" });
    await waitFor(() => expect(more).toHaveAttribute("aria-busy", "true"));
    expect(more).toHaveFocus();
    await act(async () => finish({ ok: true, message: "Analyzing." }));
    await waitFor(() => expect(more).not.toHaveAttribute("aria-busy"));
  });

  const open = async () => {
    renderPanel(true);
    await clickReady("More for Movies");
    return screen.getByRole("menu", { name: "Movies" });
  };

  it("takes focus, is walked with the arrows and closes with Escape", async () => {
    const menu = await open();
    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Refresh details", "Analyze", "Empty trash"]);
    expect(items[0]).toHaveFocus();
    expect(h.setModalOpen).toHaveBeenLastCalledWith(true);
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(items[2]).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(items[0]).toHaveFocus();
    fireEvent.keyDown(document, { key: "a" });
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More for Movies" })).toHaveFocus();
    expect(h.setModalOpen).toHaveBeenLastCalledWith(false);
  });

  it("closes on a click elsewhere and when focus leaves", async () => {
    await open();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "More for Movies" }));
    fireEvent.blur(screen.getAllByRole("menuitem")[0], { relatedTarget: screen.getByRole("button", { name: "Clean bundles" }) });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});

describe("Plex maintenance, states", () => {
  it("says a library is being scanned and asks again until it is done", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.panel.value = fullData({ sections: [{ ...library, refreshing: true }] });
    renderPanel();
    expect(await screen.findByText("Scanning now")).toBeInTheDocument();
    h.panel.value = fullData();
    await act(() => vi.advanceTimersByTimeAsync(SCAN_POLL_MS));
    expect(await screen.findByText("2 hours ago")).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(SCAN_POLL_MS * 2));
    expect(h.getPlexPanelData).toHaveBeenCalledTimes(2);
  });

  it("says so when an action never reaches Aerie", async () => {
    h.cleanBundlesAction.mockRejectedValueOnce(new Error("offline"));
    renderPanel();
    await clickReady("Clean bundles");
    await waitFor(() => expect(flash).toHaveBeenCalledWith("That didn’t reach Aerie. Try again.", "failed"));
  });

  it("says so when it cannot read", async () => {
    h.getPlexPanelData.mockRejectedValueOnce(new Error("offline"));
    renderPanel();
    expect(await screen.findByText(/Couldn’t ask Plex/)).toBeInTheDocument();
  });

  it("offers nothing without a key", async () => {
    h.panel.value = { configured: false, hasToken: false, sections: [], tasks: [] };
    renderPanel();
    expect(await screen.findByText(/turned off or has no key/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("says what Plex did not report", async () => {
    h.panel.value = fullData({ sections: [], tasks: [] });
    renderPanel();
    expect(await screen.findByText("No libraries found.")).toBeInTheDocument();
    expect(screen.getByText(/no scheduled tasks/)).toBeInTheDocument();
  });

  it("claims nothing about the lists when Plex could not be reached", async () => {
    h.panel.value = fullData({ error: "Could not reach Plex.", sections: [], tasks: [] });
    renderPanel();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not reach Plex.");
    expect(screen.queryByText("No libraries found.")).not.toBeInTheDocument();
    expect(screen.queryByText(/no scheduled tasks/)).not.toBeInTheDocument();
  });

  it("keeps counting the time since a scan while the tab stays open", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPanel();
    expect(await screen.findByText("2 hours ago")).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(3_600_000));
    expect(screen.getByText("3 hours ago")).toBeInTheDocument();
    expect(h.getPlexPanelData).toHaveBeenCalledTimes(1);
  });
});
