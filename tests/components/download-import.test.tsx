// Choosing what a stuck download is: the button, the dialog, the match picker and what follows.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { okRegion, render } from "../messages";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import type { DownloadItem, Downloads as Queue } from "@/lib/media/downloadTypes";
import type { ImportCandidate } from "@/lib/media/importTypes";

const state = vi.hoisted(() => ({ levels: {} as object, refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/downloads" }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => false }));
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
import { IMPORT_POLL_MS, IMPORT_POLLS, outcome } from "@/components/downloads/useImport";

const item = (title: string, over: Partial<DownloadItem> = {}): DownloadItem => ({
  key: title,
  serviceId: "sonarr",
  queueIds: [2],
  title,
  release: `${title}.REL`,
  pct: 100,
  sizeBytes: 100,
  leftBytes: 0,
  state: "attention",
  importable: true,
  ...over,
});
const show = item("Hollow", { subtitle: "S02E03", seasons: [2] });
const film = item("Lantern", { serviceId: "radarr", queueIds: [9], downloadId: "abc" });

const seriesFile: ImportCandidate = {
  index: 0,
  path: "hollow.mkv",
  sizeBytes: 2 * 1_073_741_824,
  match: null,
  series: { tvdbId: 79, title: "Hollow", seasons: [1, 2] },
  quality: "WEBDL-1080p",
  languages: ["English"],
  warnings: ["Unable to identify the episode"],
};
const sample: ImportCandidate = { index: 1, path: "sample.mkv", sizeBytes: 5, match: null, languages: [], warnings: ["Sample"] };
const movieFile: ImportCandidate = { index: 0, path: "lantern.mkv", sizeBytes: 5, match: { kind: "movie", tmdbId: 900, title: "Lantern", year: 2026 }, languages: [], warnings: [] };

let queue: Queue;
let answers: Record<string, { status?: number; body: unknown }>;
let asked: string[];
const fetchMock = vi.fn(async (url: string) => {
  if (url === "/api/downloads") return { ok: true, status: 200, json: async () => queue };
  asked.push(url);
  const key = Object.keys(answers).find((k) => url.startsWith(k));
  const { status = 200, body } = key ? answers[key] : { status: 404, body: {} };
  return { ok: status < 400, status, json: async () => body };
});
const tick = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const click = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await tick();
};
const dialog = () => within(screen.getByRole("dialog"));
const importButton = () => dialog().getByRole("button", { name: "Import" });
const draw = async () => {
  render(<Downloads />);
  await tick();
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/downloads");
  state.levels = ADMIN_LEVELS;
  queue = { items: [show, film], sources: [{ id: "sonarr", name: "Sonarr", ok: true }], importedToday: 0 };
  asked = [];
  answers = {
    "/api/downloads/import?service=sonarr&queueId=2": { body: { files: [seriesFile, sample] } },
    "/api/downloads/import?service=radarr&downloadId=abc": { body: { files: [movieFile] } },
    "/api/downloads/import/episodes": { body: { episodes: [{ number: 3, title: "Lamp Oil", hasFile: false }, { number: 4, hasFile: true }] } },
    "/api/downloads/import/titles?service=radarr": { body: { titles: [{ tmdbId: 901, title: "Salt", year: 2023 }] } },
    "/api/downloads/import/titles?service=sonarr": { body: { titles: [{ tvdbId: 80, title: "Thaw", seasons: [0, 1] }] } },
    "/api/downloads/command": { body: { status: "completed", stuck: false } },
  };
  vi.mocked(importDownload).mockResolvedValue({ ok: true, message: "Importing…", service: "sonarr", commandId: 4 });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the button", () => {
  it("is on importable downloads, for people who may change them", async () => {
    queue.items = [show, film, item("Winter", { importable: undefined })];
    await draw();
    expect(screen.getAllByRole("button", { name: "Choose the episode" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Choose the movie" })).toHaveLength(1);
  });

  it("is not there with read only, also through the link", async () => {
    state.levels = { ...NO_LEVELS, downloads: "read" };
    window.history.replaceState(null, "", "/downloads?import=sonarr:2");
    await draw();
    expect(screen.queryByRole("button", { name: /Choose the/ })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("a link to a download", () => {
  it("opens its dialog once and leaves the address clean", async () => {
    window.history.replaceState(null, "", "/downloads?import=s5:2");
    await draw();
    expect(screen.getByRole("dialog", { name: "Choose the episode" })).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("does nothing for a download that isn't there", async () => {
    window.history.replaceState(null, "", "/downloads?import=sonarr:77");
    await draw();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("a series", () => {
  it("asks for the episodes before it can be imported, then follows the command", async () => {
    await draw();
    await click("Choose the episode");
    expect(dialog().getByRole("checkbox", { name: "hollow.mkv" })).toBeChecked();
    expect(dialog().getByRole("checkbox", { name: "sample.mkv" })).not.toBeChecked();
    expect(dialog().getByText("Unable to identify the episode")).toBeInTheDocument();
    expect(dialog().getByText("WEBDL-1080p · English · 2.0 GB")).toBeInTheDocument();
    expect(importButton()).toBeDisabled();

    await click("Change: hollow.mkv");
    // The queue says season 2.
    expect(dialog().getByRole("combobox", { name: "Season" })).toHaveValue("2");
    fireEvent.click(dialog().getByRole("checkbox", { name: /3\. Lamp Oil/ }));
    fireEvent.click(dialog().getByRole("checkbox", { name: /4\. Episode/ }));
    expect(dialog().getByText("Hollow S02E03, S02E04")).toBeInTheDocument();
    await click("Done: hollow.mkv");

    await act(async () => { fireEvent.click(importButton()); });
    expect(importDownload).toHaveBeenCalledWith(
      { serviceId: "sonarr", queueId: 2, shown: { title: "Hollow", release: "Hollow.REL" } },
      [{ index: 0, path: "hollow.mkv", match: { kind: "series", tvdbId: 79, season: 2, episodes: [3, 4] } }],
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(okRegion()).toHaveTextContent("Importing…");
    expect(screen.getByRole("heading", { level: 3, name: /Hollow/ }).closest("li")).toHaveAttribute("aria-busy", "true");

    await tick(IMPORT_POLL_MS);
    expect(asked).toContain("/api/downloads/command?service=sonarr&id=4");
    expect(okRegion()).toHaveTextContent("Imported.");
    expect(state.refresh).toHaveBeenCalled();
  });

  it("takes another series, with its season and episodes", async () => {
    await draw();
    await click("Choose the episode");
    await click("Change: hollow.mkv");
    await click("Another series");
    fireEvent.change(dialog().getByRole("searchbox"), { target: { value: "tha" } });
    await tick(300);
    await click("Thaw");
    expect(dialog().getByRole("combobox", { name: "Season" })).toHaveValue("1");
    fireEvent.change(dialog().getByRole("combobox"), { target: { value: "0" } });
    await tick();
    expect(dialog().getByRole("option", { name: "Specials" })).toBeInTheDocument();
    fireEvent.click(dialog().getByRole("checkbox", { name: /3\. Lamp Oil/ }));
    expect(dialog().getByText("Thaw S00E03")).toBeInTheDocument();
    expect(importButton()).toBeEnabled();
  });
});

describe("a movie", () => {
  it("can be corrected, and keeps the dialog with the reason when refused", async () => {
    vi.mocked(importDownload).mockResolvedValue({ ok: false, message: "The files have changed.", changed: true });
    await draw();
    await click("Choose the movie");
    expect(dialog().getByText("Lantern (2026)")).toBeInTheDocument();
    await click("Change: lantern.mkv");
    fireEvent.change(dialog().getByRole("searchbox"), { target: { value: "sal" } });
    await tick(300);
    await click("Salt (2023)");
    await act(async () => { fireEvent.click(importButton()); });
    await tick();
    expect(importDownload).toHaveBeenCalledWith(expect.anything(), [{ index: 0, path: "lantern.mkv", match: { kind: "movie", tmdbId: 901 } }]);
    expect(dialog().getByRole("alert")).toHaveTextContent("The files have changed.");
    // Read again, with the server's guess back.
    expect(asked.filter((u) => u.includes("downloadId=abc"))).toHaveLength(2);
    expect(dialog().getByText("Lantern (2026)")).toBeInTheDocument();
  });

  it("says when a search finds nothing or fails", async () => {
    answers["/api/downloads/import/titles?service=radarr"] = { body: { titles: [] } };
    await draw();
    await click("Choose the movie");
    await click("Change: lantern.mkv");
    fireEvent.change(dialog().getByRole("searchbox"), { target: { value: "zz" } });
    await tick(300);
    expect(dialog().getByText("No movie with that title is in the library.")).toBeInTheDocument();
    answers["/api/downloads/import/titles?service=radarr"] = { status: 502, body: {} };
    fireEvent.change(dialog().getByRole("searchbox"), { target: { value: "yy" } });
    await tick(300);
    expect(dialog().getByText("The search didn’t work. Please try again.")).toBeInTheDocument();
  });

  it.each([
    [502, { message: "Radarr is away." }, "The files couldn’t be read. Radarr is away."],
    [404, {}, "It isn’t waiting to be imported any more."],
  ])("says why the files aren't there (%s)", async (status, body, text) => {
    answers["/api/downloads/import?service=radarr&downloadId=abc"] = { status, body };
    await draw();
    await click("Choose the movie");
    expect(dialog().getByRole("alert")).toHaveTextContent(text);
    expect(importButton()).toBeDisabled();
  });

  it("reads the files again on request", async () => {
    const good = answers["/api/downloads/import?service=radarr&downloadId=abc"];
    answers["/api/downloads/import?service=radarr&downloadId=abc"] = { status: 502, body: {} };
    await draw();
    await click("Choose the movie");
    answers["/api/downloads/import?service=radarr&downloadId=abc"] = good;
    await click("Try again");
    expect(dialog().queryByRole("alert")).toBeNull();
    expect(dialog().getByRole("checkbox", { name: "lantern.mkv" })).toBeChecked();
  });

  it("reports an import that couldn't be sent, and one that can't be followed", async () => {
    vi.mocked(importDownload).mockRejectedValueOnce(new Error("offline"));
    await draw();
    await click("Choose the movie");
    await act(async () => { fireEvent.click(importButton()); });
    expect(dialog().getByRole("alert")).toHaveTextContent("That couldn’t be sent.");
    answers["/api/downloads/command"] = { status: 404, body: {} };
    await act(async () => { fireEvent.click(importButton()); });
    await tick(IMPORT_POLL_MS);
    expect(okRegion()).toHaveTextContent("Still importing.");
  });

  it("stops asking after a while", async () => {
    answers["/api/downloads/command"] = { body: { status: "started" } };
    await draw();
    await click("Choose the movie");
    await act(async () => { fireEvent.click(importButton()); });
    await tick(IMPORT_POLL_MS * IMPORT_POLLS);
    expect(asked.filter((u) => u.startsWith("/api/downloads/command"))).toHaveLength(IMPORT_POLLS);
    expect(okRegion()).toHaveTextContent("Still importing.");
  });
});

it("words how an import ended", () => {
  expect(outcome({ status: "failed", message: "Disk full" })).toEqual({ ok: false, message: "The import failed. Disk full" });
  expect(outcome({ status: "completed", stuck: true })).toMatchObject({ ok: false });
});
