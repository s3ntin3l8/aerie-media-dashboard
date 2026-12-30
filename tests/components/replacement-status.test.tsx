import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const actions = vi.hoisted(() => ({ retryReplacementImport: vi.fn(), allowReplacementUpgrades: vi.fn(), restoreReplaced: vi.fn() }));
vi.mock("@/app/(portal)/library/actions", () => actions);
const portal = vi.hoisted(() => ({ levels: {} as Record<string, string>, setModalOpen: () => {} }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => portal }));
const page = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("@/components/title/TitleContext", () => ({ useTitlePage: () => page }));

import { ReplacementStatus } from "@/components/title/ReplacementStatus";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import type { ReplacementView } from "@/lib/media/replacementTypes";
import type { TitleDetail } from "@/lib/media/titleTypes";

const item = (more: Partial<ReplacementView> = {}): ReplacementView => ({
  id: 3, source: "release", kind: "movie", externalId: 100, title: "Film", season: null, episodes: null, state: "done", reason: null, keep: true,
  oldText: "4K, Dolby Vision", newText: "4K, Dolby Vision, Dolby Digital+", oldNames: ["Film.mkv"], oldSizeBytes: 60 * 1024 ** 3,
  newSizeBytes: 30 * 1024 ** 3, score: 50, oldFile: "bin", may: { retryImport: false, allowUpgrades: true, restore: false }, createdAt: "", finishedAt: null, ...more,
});
const title = { kind: "movie", tmdbId: 100, library: {} } as TitleDetail;

let items: ReplacementView[] = [];
const fetchMock = vi.fn(async () => Response.json({ items }));
const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockClear();
  page.refresh.mockClear();
  portal.levels = ADMIN_LEVELS;
  items = [item()];
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a title's replaced file", () => {
  it("is marked “Keep this version”, with both versions and where the old one is", async () => {
    render(<ReplacementStatus title={title} />);
    await settle();
    expect(screen.getByText("Keep this version")).toBeTruthy();
    expect(screen.getByText(/^4K, Dolby Vision, 60(\.0)? GB$/)).toBeTruthy();
    expect(screen.getByText("The old file is in the recycle bin.")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith("/api/library/replacements?kind=movie&id=100", expect.anything());
    await settle(60_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("allows upgrades again, then reads anew", async () => {
    actions.allowReplacementUpgrades.mockResolvedValue({ ok: true, message: "Upgrades are allowed again." });
    render(<ReplacementStatus title={title} />);
    await settle();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Allow upgrades again" })));
    await settle();
    expect(actions.allowReplacementUpgrades).toHaveBeenCalledWith(3);
    expect(screen.getByText("Upgrades are allowed again.")).toBeTruthy();
    expect(page.refresh).toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("offers the import again with the reason, and says when no answer came", async () => {
    items = [item({ state: "attention", reason: "The old file is gone", keep: false, oldFile: null, season: 2, episodes: [4], may: { retryImport: true, allowUpgrades: false, restore: false } })];
    actions.retryReplacementImport.mockRejectedValue(new Error("network"));
    render(<ReplacementStatus title={title} />);
    await settle();
    expect(screen.getByText("S02E04: Needs a look")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe("The old file is gone");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Try the import again" })));
    expect(screen.getByText(/No answer came back/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow upgrades again" })).toBeNull();
  });

  it("is read again while it runs, and the page too once it ends", async () => {
    items = [item({ state: "downloading", keep: false, season: 1, oldFile: null, may: { retryImport: false, allowUpgrades: false, restore: false } })];
    render(<ReplacementStatus title={title} />);
    await settle();
    expect(screen.getByText("Season 1: Downloading the new file")).toBeTruthy();
    items = [item()];
    await settle(10_000);
    expect(screen.getByText("Replaced")).toBeTruthy();
    expect(page.refresh).toHaveBeenCalledTimes(1);
  });

  it("offers the old version back and says when it is on its way", async () => {
    items = [item({ may: { retryImport: false, allowUpgrades: false, restore: true } })];
    actions.restoreReplaced.mockResolvedValue({ ok: true, message: "The old version is being brought back." });
    render(<ReplacementStatus title={title} />);
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Bring back the old version" }));
    items = [item({ id: 4, source: "restore", state: "importing", keep: false, oldFile: null, may: { retryImport: false, allowUpgrades: false, restore: false } })];
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Bring it back" })));
    await settle();
    expect(screen.getByText("Bringing back the old version")).toBeTruthy();
  });

  it("shows nothing without library write or without a replacement", async () => {
    portal.levels = { ...NO_LEVELS, library: "read" };
    const { container, rerender } = render(<ReplacementStatus title={title} />);
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();
    portal.levels = ADMIN_LEVELS;
    items = [];
    rerender(<ReplacementStatus title={title} />);
    await settle();
    expect(container.innerHTML).toBe("");
  });
});
