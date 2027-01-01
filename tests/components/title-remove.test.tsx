// The title page's menu and the "Remove from library" dialog.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { RemoveInfo } from "@/lib/media/removeTypes";
import type { TitleDetail } from "@/lib/media/titleTypes";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels }));
const actions = vi.hoisted(() => ({ removeTitle: vi.fn(), addTitle: vi.fn(), setMonitored: vi.fn(), startSearch: vi.fn() }));
vi.mock("@/app/(portal)/library/leaving-actions", () => ({ keepTitle: vi.fn() }));
vi.mock("@/app/(portal)/library/actions", () => actions);
vi.mock("@/app/(portal)/library/follow-actions", () => ({ getFollowStateAction: async () => null }));
vi.mock("@/components/title/Subtitles", () => ({ MovieSubtitles: () => null, EpisodeSubtitles: () => null, SeasonSubtitles: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/requests/RequestDialog", () => ({ RequestDialog: () => null }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: viewer.levels, setModalOpen: vi.fn() }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => ({ services: [] }), useSnapshot: (pick: (s: unknown) => unknown) => pick({ services: [] }) }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => false }));

import { TitlePage } from "@/components/views/TitlePage";

const here: TitleDetail = {
  kind: "movie", tmdbId: 9104, title: "Night Tram", year: 2025, genres: [], releaseDates: {}, serviceId: "radarr", libraryKnown: true,
  library: { monitored: true, sizeBytes: 3 * 1024 ** 3, state: "available", file: null },
  request: null, history: [], unavailable: [], incomplete: false, links: {},
};
const facts: RemoveInfo = { folder: "/data/movies/Night Tram", sizeBytes: 3 * 1024 ** 3, recycleBin: true, downloading: false };

let title = here;
let info: RemoveInfo = facts;
let infoStatus = 200;
const fetchMock = vi.fn(async (url: string) =>
  url.startsWith("/api/media/remove-info") ? Response.json(info, { status: infoStatus }) : Response.json(title),
);
const tick = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
};

beforeEach(() => {
  viewer.levels = ADMIN_LEVELS;
  title = here;
  info = facts;
  infoStatus = 200;
  fetchMock.mockClear();
  actions.removeTitle.mockReset().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

async function page(kind: "movie" | "series" = "movie") {
  render(<TitlePage kind={kind} id={kind === "movie" ? 9104 : 79201} />);
  await tick();
}
const menu = () => screen.queryByRole("button", { name: /Actions for/ });
async function openDialog() {
  fireEvent.click(menu()!);
  fireEvent.click(screen.getByRole("button", { name: /Remove from library/ }));
  await tick();
}
const files = () => screen.getByRole("switch", { name: "Also delete the files" }) as HTMLInputElement;
const press = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await tick();
};

describe("who gets the menu", () => {
  it.each<[string, Partial<TitleDetail>, SectionLevels]>([
    ["with only library read", {}, { ...NO_LEVELS, library: "read" }],
    ["for a title that isn't there", { library: null }, ADMIN_LEVELS],
  ])("has none %s", async (_name, over, levels) => {
    viewer.levels = levels;
    title = { ...here, ...over };
    await page();
    expect(menu()).toBeNull();
  });
});

describe("the dialog", () => {
  it("names title, folder and size, with both choices off", async () => {
    await page();
    await openDialog();
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("Night Tram");
    expect(dialog.textContent).toContain("/data/movies/Night Tram");
    expect(dialog.textContent).toContain("3.0 GB");
    expect(files().checked).toBe(false);
    expect((screen.getByRole("checkbox", { name: /import lists/ }) as HTMLInputElement).checked).toBe(false);
    expect(dialog.textContent).not.toMatch(/recycle bin|download/i);
    await press("Remove from library");
    expect(actions.removeTitle).toHaveBeenCalledWith({ kind: "movie", externalId: 9104, deleteFiles: false, exclude: false });
    expect(screen.getByRole("dialog").textContent).toContain("still in the folder");
  });

  it.each<[boolean | null, RegExp]>([
    [true, /go to the recycle bin/],
    [false, /can’t be undone/],
    [null, /may not be undoable/],
  ])("says what deleting does with recycle bin %s", async (recycleBin, text) => {
    info = { ...facts, recycleBin };
    await page();
    await openDialog();
    fireEvent.click(files());
    expect(screen.getByRole("alert").textContent).toMatch(text);
    expect(screen.queryByRole("button", { name: "Remove from library" })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: /import lists/ }));
    await press("Delete 3.0 GB of files");
    expect(actions.removeTitle).toHaveBeenCalledWith({ kind: "movie", externalId: 9104, deleteFiles: true, exclude: true });
  });

  it("sends a series by its TVDB id", async () => {
    title = { ...here, kind: "series", tvdbId: 79201 };
    await page("series");
    await openDialog();
    await press("Remove from library");
    expect(actions.removeTitle).toHaveBeenCalledWith({ kind: "series", externalId: 79201, deleteFiles: false, exclude: false });
  });

  it.each<[boolean | null, RegExp]>([
    [true, /A download of it is running/],
    [null, /couldn’t be checked/],
  ])("warns about the queue (%s)", async (downloading, text) => {
    info = { ...facts, downloading };
    await page();
    await openDialog();
    expect(screen.getByRole("dialog").textContent).toMatch(text);
  });

  it("offers no file switch when there are no files", async () => {
    info = { ...facts, sizeBytes: 0 };
    await page();
    await openDialog();
    expect(screen.queryByRole("switch", { name: "Also delete the files" })).toBeNull();
  });

  it("stays on the page, with the warning, after the title is gone", async () => {
    actions.removeTitle.mockResolvedValue({ ok: true, warning: "The request system still lists it." });
    await page();
    await openDialog();
    title = { ...here, library: null };
    await press("Remove from library");
    expect(screen.getByRole("status").textContent).toContain("still lists it");
    expect(screen.getByText("Not here yet")).toBeTruthy();
    expect(menu()).toBeNull();
    await press("Done");
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(document.activeElement?.className).toBe("title-back");
  });

  it("asks once more for a protected title, and sends what was confirmed", async () => {
    info = { ...facts, kept: { name: "Bo", until: "2027-12-31T00:00:00Z", token: "t1" } };
    await page();
    await openDialog();
    expect(screen.getByRole("alert").textContent).toContain("Bo asked to keep this until 31 December 2027.");
    const go = screen.getByRole("button", { name: "Remove from library" });
    expect(go).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Remove it anyway" }));
    expect(go).toBeEnabled();
    await press("Remove from library");
    expect(actions.removeTitle).toHaveBeenCalledWith(expect.objectContaining({ confirmKept: "t1" }));
  });

  it("reads the facts again after a refusal, and wants a new protection confirmed", async () => {
    actions.removeTitle.mockResolvedValueOnce({ ok: false, message: "Someone has asked to keep this title." });
    await page();
    await openDialog();
    info = { ...facts, kept: { name: "Cy", until: "2027-12-31T00:00:00Z", token: "t2" } };
    await press("Remove from library");
    expect(screen.getByRole("checkbox", { name: "Remove it anyway" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Remove from library" })).toBeDisabled();
  });

  it("shows why it failed and lets the person try again", async () => {
    actions.removeTitle.mockResolvedValueOnce({ ok: false, message: "That couldn't be removed." });
    await page();
    await openDialog();
    await press("Remove from library");
    expect(screen.getByRole("alert").textContent).toBe("That couldn't be removed.");
    await press("Remove from library");
    expect(actions.removeTitle).toHaveBeenCalledTimes(2);
  });

  it("says no answer came when the action throws, and sends once per tap", async () => {
    actions.removeTitle.mockRejectedValue(new Error("network"));
    await page();
    await openDialog();
    const button = screen.getByRole("button", { name: "Remove from library" });
    fireEvent.click(button);
    fireEvent.click(button);
    await tick();
    expect(actions.removeTitle).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toContain("No answer");
  });

  it("offers nothing to press but Done when the title is already gone", async () => {
    infoStatus = 404;
    await page();
    await openDialog();
    expect(screen.getByRole("dialog").textContent).toContain("no longer in the library");
    expect(screen.queryByRole("button", { name: "Remove from library" })).toBeNull();
  });

  it("can't remove until the facts are read, and reads them again on request", async () => {
    infoStatus = 502;
    await page();
    await openDialog();
    expect(screen.queryByRole("button", { name: "Remove from library" })).toBeNull();
    infoStatus = 200;
    await press("Try again");
    expect(screen.getByRole("button", { name: "Remove from library" })).toBeTruthy();
  });
});
