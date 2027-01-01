// "Add" on a title's page and its dialog.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { AddOptions } from "@/lib/media/addTypes";
import type { TitleDetail } from "@/lib/media/titleTypes";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels, phone: false }));
const actions = vi.hoisted(() => ({ addTitle: vi.fn(), setMonitored: vi.fn(), startSearch: vi.fn() }));
vi.mock("@/app/(portal)/library/leaving-actions", () => ({ keepTitle: vi.fn() }));
vi.mock("@/app/(portal)/library/actions", () => actions);
vi.mock("@/app/(portal)/library/follow-actions", () => ({ getFollowStateAction: async () => null }));
vi.mock("@/components/title/Subtitles", () => ({ MovieSubtitles: () => null, EpisodeSubtitles: () => null, SeasonSubtitles: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/requests/RequestDialog", () => ({ RequestDialog: () => null }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: viewer.levels, setModalOpen: vi.fn() }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => ({ services: [] }), useSnapshot: (pick: (s: unknown) => unknown) => pick({ services: [] }) }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => viewer.phone }));

import { TitlePage } from "@/components/views/TitlePage";

const absent: TitleDetail = {
  kind: "movie", tmdbId: 9103, title: "Fourth Ferry", year: 2022, genres: [], releaseDates: {}, serviceId: "radarr", libraryKnown: true,
  library: null, request: null, history: [], unavailable: [], incomplete: false, links: {},
};
const options: AddOptions = {
  profiles: [{ id: 1, name: "HD-1080p" }, { id: 2, name: "Ultra-HD" }],
  folders: [{ id: 1, label: "/data/movies", freeBytes: 2 * 1024 ** 4 }, { id: 2, label: "/data/archive" }],
  profileId: 2,
  folderId: 1,
};

let title = absent;
let optionsStatus = 200;
const fetchMock = vi.fn(async (url: string) =>
  url.startsWith("/api/media/add-options") ? Response.json(options, { status: optionsStatus }) : Response.json(title),
);
const titleReads = () => fetchMock.mock.calls.filter(([u]) => !u.startsWith("/api/media/add-options")).length;
const tick = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
};

beforeEach(() => {
  localStorage.clear();
  viewer.levels = ADMIN_LEVELS;
  viewer.phone = false;
  title = absent;
  optionsStatus = 200;
  fetchMock.mockClear();
  actions.addTitle.mockReset().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

async function open(kind: "movie" | "series" = "movie") {
  const view = render(<TitlePage kind={kind} id={kind === "movie" ? 9103 : 79201} />);
  await tick();
  return view;
}
const addButton = () => screen.queryByRole("button", { name: "library_add Add" });
const openDialog = async () => {
  fireEvent.click(addButton()!);
  await tick();
};
const value = (label: string) => (screen.getByRole("combobox", { name: label }) as HTMLSelectElement).value;

describe("who is offered Add", () => {
  it("is offered beside Request for a title that isn't there", async () => {
    await open();
    expect(addButton()).not.toBeNull();
    expect(screen.getByRole("button", { name: /Request$/ })).toBeTruthy();
  });

  it.each<[string, Partial<TitleDetail>, SectionLevels]>([
    ["with only library read", {}, { ...NO_LEVELS, library: "read" }],
    ["for a title that is there", { library: { monitored: true, sizeBytes: 1, state: "missing", file: null } }, ADMIN_LEVELS],
    ["when the library can't say", { libraryKnown: false }, ADMIN_LEVELS],
  ])("is not offered %s", async (_name, over, levels) => {
    viewer.levels = levels;
    title = { ...absent, ...over };
    await open();
    expect(addButton()).toBeNull();
  });

  it("is in the phone's footer when there is nothing to watch or request", async () => {
    viewer.phone = true;
    title = { ...absent, request: { status: "pending", own: false } };
    const { container } = await open();
    expect(container.querySelector(".title-footer")!.contains(addButton())).toBe(true);
  });
});

describe("the dialog", () => {
  it("preselects what is used most, with free space, and sends the choices", async () => {
    await open();
    await openDialog();
    expect([value("Quality"), value("Folder")]).toEqual(["2", "1"]);
    expect(screen.getByRole("option", { name: "/data/movies (2.0 TB free)" })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Monitor" })).toBeNull();
    expect((screen.getByRole("checkbox", { name: "Search right away" }) as HTMLInputElement).checked).toBe(true);

    const before = titleReads();
    fireEvent.click(screen.getByRole("button", { name: "Add movie" }));
    await tick();
    expect(actions.addTitle).toHaveBeenCalledWith({ kind: "movie", id: 9103, profileId: 2, folderId: 1, search: true });
    expect(screen.getByText("Added")).toBeTruthy();
    expect(titleReads()).toBe(before + 1);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks what to monitor for a series and remembers the last choice", async () => {
    title = { ...absent, kind: "series", tvdbId: 79201, serviceId: "sonarr" };
    await open("series");
    await openDialog();
    fireEvent.change(screen.getByRole("combobox", { name: "Monitor" }), { target: { value: "future" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Folder" }), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Search right away" }));
    fireEvent.click(screen.getByRole("button", { name: "Add series" }));
    await tick();
    expect(actions.addTitle).toHaveBeenCalledWith({ kind: "series", id: 79201, profileId: 2, folderId: 2, search: false, monitor: "future" });

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await openDialog();
    expect([value("Folder"), value("Monitor")]).toEqual(["2", "future"]);
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
  });

  it("ignores a remembered folder that is gone", async () => {
    localStorage.setItem("aerie.add.movie", JSON.stringify({ folderId: 9, profileId: 1 }));
    await open();
    await openDialog();
    expect([value("Quality"), value("Folder")]).toEqual(["1", "1"]);
  });

  it("shows why it wasn't added and lets the person try again", async () => {
    actions.addTitle.mockResolvedValue({ ok: false, message: "Fourth Ferry is already in the library." });
    await open();
    await openDialog();
    fireEvent.click(screen.getByRole("button", { name: "Add movie" }));
    await tick();
    expect(screen.getByRole("alert").textContent).toBe("Fourth Ferry is already in the library.");
    expect((screen.getByRole("button", { name: "Add movie" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it.each<[string, Partial<AddOptions>, string]>([
    ["quality profile", { profiles: [] }, "There is no quality profile to add it with."],
    ["folder", { folders: [] }, "There is no folder to add it to."],
  ])("says there is no %s without naming the service", async (_name, over, text) => {
    fetchMock.mockImplementationOnce(async () => Response.json(title));
    await open();
    fetchMock.mockImplementationOnce(async () => Response.json({ ...options, ...over }));
    await openDialog();
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole("dialog").textContent).not.toMatch(/radarr|sonarr/i);
    expect(screen.queryByRole("button", { name: "Add movie" })).toBeNull();
  });

  it("offers to read the choices again when they can't be read", async () => {
    optionsStatus = 502;
    await open();
    await openDialog();
    expect(screen.getByRole("alert").textContent).toBe("The choices couldn’t be read right now.");
    optionsStatus = 200;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await tick();
    expect(value("Quality")).toBe("2");
  });
});
