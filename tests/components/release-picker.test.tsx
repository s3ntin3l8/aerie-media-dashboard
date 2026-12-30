// "Choose a release": searching, the list, filters and sorting, grabbing, and both layouts.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import React from "react";
import type { Release } from "@/lib/media/releaseTypes";

const viewer = vi.hoisted(() => ({ phone: false }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => viewer.phone }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ setModalOpen: vi.fn() }) }));

import { ReleasePicker, type ReleasePickerProps } from "@/components/modals/ReleasePicker";
import { ASK_AGAIN_MS, searchUrl } from "@/components/modals/release/useReleaseSearch";

const release = (index: number, over: Partial<Release> = {}): Release => ({
  index, title: `Night.Tram.2160p.WEB-DL-G${index}`, indexer: "Harbour", protocol: "torrent", ageMinutes: 60 * (index + 1), size: (index + 1) * 1024 ** 3,
  seeders: 10 * index, quality: "WEBDL-2160p", customFormats: [], customFormatScore: 100 - index, languages: ["English"], rejected: false, rejections: [], ...over,
});
const LIST = [
  release(0),
  release(1, { protocol: "usenet", seeders: undefined, indexer: "Northgate" }),
  release(2, { rejected: true, rejections: ["Quality is not wanted", "Not enough seeders"] }),
];

let answers: (object | number | Error)[] = [];
let signals: AbortSignal[] = [];
const fetchMock = vi.fn(async (_url: string, init: { signal: AbortSignal }) => {
  signals.push(init.signal);
  const next = answers.length > 1 ? answers.shift()! : answers[0];
  if (next instanceof Error) throw next;
  return typeof next === "number" ? new Response("<html>", { status: next }) : Response.json(next);
});
const done = (releases: Release[] = LIST) => ({ status: "done", searchId: "s1", service: "radarr", releases });

const grab = vi.fn();
const onGrabbed = vi.fn();
const onClose = vi.fn();
const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
async function open(props: Partial<ReleasePickerProps> = {}) {
  const view = render(
    <ReleasePicker target={{ kind: "movie", tmdbId: 9104 }} title="Night Tram, 2025" grab={grab} onGrabbed={onGrabbed} onClose={onClose} {...props} />,
  );
  await tick();
  return view;
}
const rows = () => screen.getAllByRole("row").slice(1).map((r) => within(r).getByText(/^Night\.Tram/).textContent!.slice(-2));
const press = (name: RegExp | string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

beforeEach(() => {
  vi.useFakeTimers();
  viewer.phone = false;
  answers = [done()];
  signals = [];
  fetchMock.mockClear();
  grab.mockReset().mockResolvedValue({ ok: true });
  onGrabbed.mockReset();
  onClose.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("searching", () => {
  it("names a movie, a season and an episode to the route", () => {
    expect(searchUrl({ kind: "movie", tmdbId: 5 })).toBe("/api/media/releases?kind=movie&id=5");
    expect(searchUrl({ kind: "series", tvdbId: 7, season: 2 })).toBe("/api/media/releases?kind=series&id=7&season=2");
    expect(searchUrl({ kind: "series", tvdbId: 7, season: 0, episodes: [3] })).toBe("/api/media/releases?kind=series&id=7&season=0&episode=3");
  });

  it("shows the time so far and asks by the search's id until it is done", async () => {
    answers = [{ status: "searching", searchId: "a b" }, { status: "searching", searchId: "a b" }, done()];
    await open();
    expect(screen.getByRole("status")).toHaveTextContent("This can take a minute.");
    await tick(ASK_AGAIN_MS);
    expect(fetchMock.mock.calls[1][0]).toBe("/api/media/releases?searchId=a%20b");
    expect(screen.getByLabelText("1 seconds so far")).toHaveTextContent("0:01");
    await tick(ASK_AGAIN_MS);
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("aborts the request and stops asking when it is closed", async () => {
    answers = [{ status: "searching", searchId: "s1" }];
    const view = await open();
    view.unmount();
    await tick(60_000);
    expect(signals[0].aborted).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a failed search", { status: "failed", message: "The search failed. Indexer down." }, "The search failed. Indexer down."],
    ["an answer that isn't one", 504, "The search failed. Please try again."],
    ["no connection", new Error("offline"), "The search failed. Please try again."],
  ])("says so after %s and can try again", async (_, answer, text) => {
    answers = [answer, done()];
    await open();
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    await press(/Try again/);
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("offers a new search when the server no longer knows this one", async () => {
    answers = [{ status: "expired", message: "Search again." }, done()];
    await open();
    await press(/Search again/);
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("says when there is nothing, when all are rejected, and when there may be more", async () => {
    answers = [done([])];
    const view = await open();
    expect(screen.getByText("No releases were found.")).toBeInTheDocument();
    view.unmount();
    answers = [done([LIST[2]])];
    const rejected = await open();
    expect(screen.getByText(/Every release was rejected/)).toBeInTheDocument();
    expect(screen.queryByText(/may be more/)).toBeNull();
    rejected.unmount();
    answers = [done(Array.from({ length: 500 }, (_, i) => release(i)))];
    await open();
    expect(screen.getByText(/There may be more/)).toBeInTheDocument();
  });
});

describe("the list", () => {
  it("names what is here, a note, and each release in plain words", async () => {
    await open({ note: "Only Italian sound", current: { quality: "Bluray-1080p", sizeBytes: 8 * 1024 ** 3, sound: "DTS-HD MA 5.1", score: 620 } });
    expect(screen.getByText("Only Italian sound")).toBeInTheDocument();
    expect(screen.getByText("Here now:").parentElement).toHaveTextContent("1080p Blu-ray, 8.0 GB, DTS-HD MA 5.1, score +620");
    expect(screen.getAllByText("4K WEB-DL")).toHaveLength(3);
    expect(screen.getByText("Usenet")).toBeInTheDocument();
    expect(screen.getByText("Quality is not wanted")).toBeVisible();
    expect(screen.getByText("Not enough seeders")).not.toBeVisible();
    expect(screen.getByText("From 2 indexers, a few seconds ago", { exact: false })).toBeInTheDocument();
    await tick(2 * 60_000);
    expect(screen.getByText(/2 minutes ago/)).toBeInTheDocument();
  });

  it("filters by text and by chip, with counts", async () => {
    await open();
    expect(screen.getByRole("button", { name: "All 3" })).toHaveAttribute("aria-pressed", "true");
    await press("Rejected 1");
    expect(rows()).toEqual(["G2"]);
    await press("All 3");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "northgate" } });
    expect(rows()).toEqual(["G1"]);
    expect(screen.getByRole("button", { name: "Rejected 0" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "nothing" } });
    expect(screen.getByText("No release matches.")).toBeInTheDocument();
  });

  it("sorts by a column, turns round, and goes back", async () => {
    await open();
    expect(rows()).toEqual(["G0", "G1", "G2"]);
    await press("Size");
    expect(rows()).toEqual(["G2", "G1", "G0"]);
    expect(screen.getByRole("columnheader", { name: /Size/ })).toHaveAttribute("aria-sort", "descending");
    await press(/Size/);
    expect(rows()).toEqual(["G0", "G1", "G2"]);
    await press(/Size/);
    expect(screen.getByRole("columnheader", { name: "Size" })).not.toHaveAttribute("aria-sort");
    await press("Age");
    expect(screen.getByRole("columnheader", { name: /Age/ })).toHaveAttribute("aria-sort", "ascending");
    await press("Seeders");
    expect(rows()).toEqual(["G2", "G0", "G1"]);
  });

  it("is a card each with a sort menu on a phone", async () => {
    viewer.phone = true;
    await open();
    expect(screen.queryByRole("table")).toBeNull();
    const cards = () => screen.getAllByText(/^Night\.Tram/).map((n) => n.textContent!.slice(-2));
    fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), { target: { value: "large" } });
    expect(cards()).toEqual(["G2", "G1", "G0"]);
    fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), { target: { value: "best" } });
    expect(cards()).toEqual(["G0", "G1", "G2"]);
    await press(/^Grab .*G0$/);
    expect(grab).toHaveBeenCalledWith({ searchId: "s1", index: 0 });
  });
});

describe("grabbing", () => {
  it("grabs an accepted release at once and tells the caller", async () => {
    await open();
    await press(/^Grab .*G1$/);
    expect(grab).toHaveBeenCalledWith({ searchId: "s1", index: 1 });
    expect(onGrabbed).toHaveBeenCalledWith(LIST[1]);
  });

  it("asks before taking a rejected one, then forces it", async () => {
    await open();
    await press(/Take it anyway/);
    expect(grab).not.toHaveBeenCalled();
    await press("Keep looking");
    await press(/Take it anyway/);
    await press("Yes, take it");
    expect(grab).toHaveBeenCalledWith({ searchId: "s1", index: 2, force: true });
  });

  it("asks when the server says the release is rejected after all", async () => {
    grab.mockResolvedValueOnce({ ok: false, rejected: true, message: "This release was rejected." });
    await open();
    await press(/^Grab .*G0$/);
    expect(onGrabbed).not.toHaveBeenCalled();
    expect(screen.getByText("Take it although it was rejected?")).toBeInTheDocument();
    await press("Yes, take it");
    expect(grab).toHaveBeenLastCalledWith({ searchId: "s1", index: 0, force: true });
  });

  it("stays open while sending, and shows why it failed", async () => {
    let answer!: (r: unknown) => void;
    grab.mockReturnValueOnce(new Promise((r) => (answer = r)));
    await open();
    await press(/^Grab .*G0$/);
    expect(screen.getByRole("button", { name: /^Grab .*G1$/ })).toBeDisabled();
    await press(/^close$/);
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => answer({ ok: false, message: "The release couldn't be grabbed." }));
    expect(screen.getByRole("alert")).toHaveTextContent("The release couldn't be grabbed.");
    await press(/^close$/);
    expect(onClose).toHaveBeenCalled();
  });

  it("says so when the call itself fails", async () => {
    grab.mockRejectedValueOnce(new Error("gone"));
    await open();
    await press(/^Grab .*G0$/);
    expect(screen.getByRole("alert")).toHaveTextContent("Please try again.");
  });

  it("offers to search again in place when the results expired", async () => {
    grab.mockResolvedValueOnce({ ok: false, searchAgain: true, message: "Search again." });
    await open();
    await press(/^Grab .*G0$/);
    expect(screen.getByRole("alert")).toHaveTextContent("too old");
    expect(screen.queryByRole("table")).toBeNull();
    await press(/Search again/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("table")).toBeInTheDocument();
  });
});

describe("the file that is here", () => {
  const current = { quality: "Bluray-2160p", sizeBytes: 29.6 * 1024 ** 3, sound: "DTS 5.1", score: 620 };
  const line = () => screen.getByText("Here now:").parentElement;

  it("says the picture and the languages", async () => {
    await open({ current: { ...current, picture: "Dolby Vision", languages: ["English", "German"] } });
    expect(line()).toHaveTextContent("Here now: 4K Blu-ray, Dolby Vision, 29.6 GB, DTS 5.1, English and German, score +620");
  });

  it("shows SDR, and leaves English alone out", async () => {
    await open({ current: { ...current, picture: "SDR", languages: ["English"] } });
    expect(line()).toHaveTextContent("Here now: 4K Blu-ray, SDR, 29.6 GB, DTS 5.1, score +620");
  });
});
