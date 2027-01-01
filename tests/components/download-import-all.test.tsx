// "Import all": the combined card, the list of every file and the imports sent one after another.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import type { DownloadItem, Downloads as Queue } from "@/lib/media/downloadTypes";
import type { ImportCandidate } from "@/lib/media/importTypes";

const state = vi.hoisted(() => ({ phone: false, levels: {} as object, refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/downloads" }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => state.phone }));
vi.mock("@/components/portal/PortalProvider", () => ({
  usePortal: () => ({ levels: state.levels, role: "user", user: { role: "user" }, setModalOpen: vi.fn() }),
}));
vi.mock("@/components/portal/DataProvider", () => ({
  useData: () => ({ services: [], visibility: [] }), useSnapshot: (pick: (s: unknown) => unknown) => pick({ services: [], visibility: [] }),
  useRefresh: () => state.refresh,
}));
vi.mock("@/app/(portal)/downloads/actions", () => ({ importDownload: vi.fn() }));

import { importDownload } from "@/app/(portal)/downloads/actions";
import { Downloads } from "@/components/views/Downloads";
import { IMPORT_POLL_MS, IMPORT_POLLS } from "@/components/downloads/useImport";
import { summary } from "@/components/downloads/useImportAll";
import { groupStuck } from "@/components/downloads/StuckGroup";

const item = (n: number, over: Partial<DownloadItem> = {}): DownloadItem => ({
  key: `sonarr:e${n}`,
  serviceId: "sonarr",
  queueIds: [n],
  title: "Hollow",
  tvdbId: 79,
  subtitle: `S01E0${n}`,
  seasons: [1],
  release: `Hollow.E0${n}`,
  pct: 100,
  sizeBytes: 100,
  leftBytes: 0,
  state: "attention",
  importable: true,
  ...over,
});
const file = (name: string, episode?: number, warnings: string[] = []): ImportCandidate => ({
  index: 0,
  path: name,
  sizeBytes: 5,
  match: episode ? { kind: "series", tvdbId: 79, title: "Hollow", season: 1, episodes: [episode] } : null,
  series: { tvdbId: 79, title: "Hollow", seasons: [1] },
  languages: [],
  warnings,
});

let queue: Queue;
let files: Record<number, { status?: number; files?: ImportCandidate[] }>;
let commands: Record<number, object>;
const fetchMock = vi.fn(async (url: string) => {
  const answer = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });
  if (url === "/api/downloads") return answer(queue);
  if (url.startsWith("/api/downloads/command")) return answer(commands[Number(url.split("id=")[1])] ?? { status: "completed", stuck: false });
  if (url.startsWith("/api/downloads/import/episodes")) return answer({ episodes: [{ number: 1, hasFile: false }, { number: 4, title: "Lamp Oil", hasFile: false }] });
  const read = files[Number(url.split("queueId=")[1])];
  return answer({ files: read?.files ?? [] }, read?.status);
});
const tick = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const click = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await tick();
};
const dialog = () => within(screen.getByRole("dialog"));
const box = (name: string) => dialog().getByRole("checkbox", { name });
const go = () => dialog().getByRole("button", { name: /^Import( \d+ files?)?$/ });
const open = async () => {
  render(<Downloads />);
  await tick();
  await click("Import all");
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/downloads");
  state.phone = false;
  state.levels = ADMIN_LEVELS;
  queue = { items: [item(2), item(1), item(3)], sources: [{ id: "sonarr", name: "Sonarr", ok: true }], importedToday: 0 };
  files = { 1: { files: [file("one.mkv", 1)] }, 2: { files: [file("two.mkv", 2, ["Matched by ID"])] }, 3: { files: [file("three.mkv", 3)] } };
  commands = {};
  let id = 0;
  vi.mocked(importDownload).mockImplementation(async () => ({ ok: true, message: "Importing…", service: "sonarr", commandId: ++id }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the combined card", () => {
  it("stands for the episodes of one series, and shows them one by one on request", async () => {
    queue.items = [...queue.items, item(4, { title: "Alone", tvdbId: 80 }), item(5, { importable: undefined })];
    render(<Downloads />);
    await tick();
    expect(screen.getByRole("heading", { level: 3, name: /Hollow, 3 episodes are stuck/ })).toBeInTheDocument();
    // The one of another series, not the one that can't be imported.
    expect(screen.getAllByRole("button", { name: "Choose the episode" })).toHaveLength(1);
    await click("Show one by one");
    expect(screen.getAllByRole("button", { name: "Choose the episode" })).toHaveLength(4);
    await click("Show as one");
    expect(screen.getAllByRole("button", { name: "Choose the episode" })).toHaveLength(1);
  });

  it("leaves movies and single downloads as they are", () => {
    const movies = [item(1, { serviceId: "radarr" }), item(2, { serviceId: "radarr" })];
    expect(groupStuck(movies)).toEqual(movies);
    expect(groupStuck([item(1)])).toEqual([item(1)]);
  });

  it("has no button without `downloads` write", async () => {
    state.levels = { ...NO_LEVELS, downloads: "read" };
    render(<Downloads />);
    await tick();
    expect(screen.getByRole("heading", { name: /3 episodes are stuck/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Import all" })).toBeNull();
  });
});

describe.each([["desktop", false], ["phone", true]])("on a %s", (_, phone) => {
  beforeEach(() => { state.phone = phone; });

  it("needs two clicks, and sends one download after another", async () => {
    await open();
    expect(dialog().getAllByRole("checkbox").map((c) => c.closest("label")!.textContent)).toEqual(["one.mkv", "two.mkv", "three.mkv"]);
    expect(dialog().getByText("Matched by ID")).toBeInTheDocument();

    commands[1] = { status: "started" };
    await click("Import 3 files");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Import all" })).toHaveAttribute("aria-busy", "true");
    await tick(IMPORT_POLL_MS * 2);
    // The second waits for the first to end.
    expect(importDownload).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("Importing 1 of 3.");
    commands[1] = { status: "completed", stuck: false };
    await tick(IMPORT_POLL_MS * 4);
    expect(vi.mocked(importDownload).mock.calls.map(([t, c]) => [t.queueId, c[0].path])).toEqual([[1, "one.mkv"], [2, "two.mkv"], [3, "three.mkv"]]);
    expect(screen.getByRole("status")).toHaveTextContent("3 of 3 imported.");
    await click("Dismiss");
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("a mixed list", () => {
  beforeEach(() => {
    files = { 1: { files: [file("one.mkv", 1), { ...file("sample.mkv", undefined, ["Sample"]), index: 1 }] }, 2: { files: [file("two.mkv", 2)] }, 3: { files: [file("again.mkv", 2)] } };
  });

  it("marks and leaves out what has no episode, and two files for one", async () => {
    await open();
    expect(box("one.mkv")).toBeChecked();
    for (const name of ["sample.mkv", "two.mkv", "again.mkv"]) expect(box(name)).not.toBeChecked();
    expect(dialog().getAllByText("Another file is for the same episode.")).toHaveLength(2);
    expect(dialog().getByText("Choose the episode to import this file.")).toBeInTheDocument();
    expect(go()).toHaveTextContent("Import 1 file");

    fireEvent.click(box("two.mkv"));
    expect(go()).toBeEnabled();
    // The ticked one is settled, the one left out still says why.
    expect(dialog().getAllByText("Another file is for the same episode.")).toHaveLength(1);
    fireEvent.click(box("again.mkv"));
    expect(go()).toBeDisabled();
    expect(dialog().getByRole("alert")).toHaveTextContent("same episode");
    fireEvent.click(box("again.mkv"));

    // A line is changed with the editor of the single dialog.
    await click("Change: sample.mkv");
    fireEvent.click(box("4. Lamp Oil"));
    await click("Done: sample.mkv");
    fireEvent.click(box("sample.mkv"));
    await click("Import 3 files");
    await tick(IMPORT_POLL_MS * 3);
    expect(vi.mocked(importDownload).mock.calls.map(([, c]) => c.map((x) => x.path))).toEqual([["one.mkv", "sample.mkv"], ["two.mkv"]]);
  });

  it("can't send a ticked file without an episode", async () => {
    await open();
    fireEvent.click(box("sample.mkv"));
    expect(go()).toBeDisabled();
  });
});

describe("what goes wrong", () => {
  it("carries on after a failure in the middle and names it", async () => {
    commands[1] = { status: "completed", stuck: false };
    vi.mocked(importDownload)
      .mockResolvedValueOnce({ ok: true, message: "", service: "sonarr", commandId: 1 })
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ ok: true, message: "", service: "sonarr", commandId: 3 });
    await open();
    await click("Import 3 files");
    await tick(IMPORT_POLL_MS * 4);
    expect(screen.getByRole("status")).toHaveTextContent("2 of 3 imported. Not imported: Hollow S01E02 (That couldn’t be sent. Please try again).");
  });

  it("counts neither a stuck one nor one still running as worked", async () => {
    commands[1] = { status: "completed", stuck: true };
    commands[2] = { status: "started" };
    await open();
    await click("Import 3 files");
    await tick(IMPORT_POLL_MS * (IMPORT_POLLS + 4));
    expect(screen.getByRole("status")).toHaveTextContent("1 of 3 imported. Not imported: Hollow S01E01 (It’s still stuck. The download says why). Still importing: Hollow S01E02.");
    // The one still running is left out of the next go, and the button isn't busy with it.
    expect(screen.getByRole("button", { name: "Import all" })).not.toHaveAttribute("aria-busy");
    await click("Import all");
    expect(dialog().queryByRole("checkbox", { name: "two.mkv" })).toBeNull();
  });

  it.each([
    ["it imports", { state: "importing" as const, importable: undefined }],
    ["it is gone", null],
  ])("frees one that was still running once %s", async (_, next) => {
    commands[2] = { status: "started" };
    await open();
    await click("Import 3 files");
    await tick(IMPORT_POLL_MS * (IMPORT_POLLS + 4));
    const busy = () => {
      fireEvent.click(screen.getByRole("button", { name: /Show (one by one|as one)/ }));
      const card = screen.queryByRole("heading", { level: 3, name: /S01E02/ })?.closest("li");
      const is = card?.getAttribute("aria-busy");
      fireEvent.click(screen.getByRole("button", { name: /Show (one by one|as one)/ }));
      return is;
    };
    expect(busy()).toBe("true");
    // A source that doesn't answer says nothing about it.
    const all = queue;
    queue = { ...all, items: [item(1), item(3)], sources: [{ id: "sonarr", name: "Sonarr", ok: false }] };
    await tick(30_000);
    queue = all;
    await tick(30_000);
    expect(busy()).toBe("true");
    queue = { ...all, items: [item(1), ...(next ? [item(2, next)] : []), item(3)] };
    await tick(30_000);
    queue = all;
    await tick(30_000);
    expect(busy()).toBeNull();
  });

  it("stops after the current one when the page is left", async () => {
    await open();
    await click("Import 3 files");
    cleanup();
    await tick(IMPORT_POLL_MS * 5);
    expect(importDownload).toHaveBeenCalledTimes(1);
  });

  it("shows the others when a download's files can't be read, and reads again", async () => {
    files[2] = { status: 502 };
    files[3] = { files: [] };
    await open();
    expect(dialog().getByText("Hollow S01E02: The files couldn’t be read. Please try again.")).toBeInTheDocument();
    expect(dialog().getByText("Hollow S01E03: There are no files to import in this download.")).toBeInTheDocument();
    expect(go()).toHaveTextContent("Import 1 file");
    files[2] = { files: [file("two.mkv", 2)] };
    await click("Try again");
    expect(box("two.mkv")).toBeChecked();
  });

  it("words the result", () => {
    expect(summary(2, 2, [], [])).toEqual({ ok: true, message: "2 of 2 imported." });
    expect(summary(1, 0, ["A (no)"], [])).toEqual({ ok: false, message: "0 of 1 imported. Not imported: A (no)." });
  });
});
