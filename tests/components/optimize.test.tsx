import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import React from "react";
import type { CheckedRelease, ReplaceAbout } from "@/lib/media/checkedReleaseTypes";
import type { LargePage } from "@/lib/media/largeTypes";
import type { Release } from "@/lib/media/releaseTypes";
import type { ReplacementView } from "@/lib/media/replacementTypes";

const phone = vi.hoisted(() => ({ value: false }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => phone.value }));
// As Next does, follows the address once it has been written.
vi.mock("next/navigation", async () => {
  const React = await import("react");
  return {
    useSearchParams: () => {
      const [, tick] = React.useState(0);
      React.useEffect(() => {
        const on = () => tick((n) => n + 1);
        window.addEventListener("test-address", on);
        return () => window.removeEventListener("test-address", on);
      }, []);
      return new URLSearchParams(window.location.search);
    },
  };
});
const actions = vi.hoisted(() => ({ restoreReplaced: vi.fn(), startReplacement: vi.fn(), retryReplacementImport: vi.fn(), allowReplacementUpgrades: vi.fn() }));
vi.mock("@/app/(portal)/library/actions", () => actions);
// The dialog of "Bring back the old version" reaches it through ModalShell.
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ setModalOpen: () => {} }) }));

import { titleOriginFor } from "@/lib/embed/origin";
import { findHref } from "@/components/space/findLink";
import { FILTER_KEY, OptimizeTab } from "@/components/space/OptimizeTab";
import { forgetSearches, PAUSE_MS } from "@/components/space/useReleaseSearches";

const GiB = 1024 ** 3;
const facts = (gib: number, readable = true) => ({
  resolution: "2160p",
  dolbyVision: true,
  hdr10: true,
  objectSound: "lossless" as const,
  sound: "Dolby TrueHD Atmos",
  audioLanguages: ["English"],
  sizeBytes: gib * GiB,
  bitrate: 1,
  runtimeSeconds: 1,
  readable,
});
const movie = (tmdbId: number, title: string, gib = 62, readable = true) => ({
  kind: "movie" as const,
  tmdbId,
  title,
  year: 2023,
  sizeBytes: gib * GiB,
  file: { facts: facts(gib, readable), quality: "Bluray-2160p", score: 7300 },
});
const pageOf = (more: Partial<LargePage> = {}): LargePage => ({
  kind: "movie",
  minGb: 40,
  items: [movie(10, "Far Quay"), movie(11, "Cartographer", 71)],
  total: 2,
  page: 1,
  pageSize: 20,
  leftOut: { playing: 0, downloading: 0, reported: 0 },
  unread: [],
  configured: true,
  ok: true,
  ...more,
});

const release = (index: number, gib: number, score: number, name: string): Release => ({
  index,
  title: name,
  indexer: "x",
  protocol: "usenet",
  ageMinutes: 1,
  size: gib * GiB,
  quality: "WEBDL-2160p",
  customFormats: [],
  customFormatScore: score,
  languages: [],
  rejected: false,
  rejections: [],
});
const RELEASES = [release(0, 24, 8350, "KESTREL"), release(1, 19, 7150, "LOWTIDE"), release(2, 16, 4850, "NORTH")];
const check = (index: number, saved: number, more: Partial<CheckedRelease> = {}): CheckedRelease => ({
  index,
  allowed: true,
  reasons: [],
  warnings: [],
  text: `words ${index}`,
  savedBytes: saved * GiB,
  gains: [],
  ...more,
});
const CHECKS = [check(0, 38), check(1, 43, { gains: ["Atmos"] }), check(2, 46, { allowed: false, reasons: ["Would lose Atmos"] })];
const about = (more: Partial<ReplaceAbout> = {}): ReplaceAbout => ({
  title: "Far Quay",
  sizeBytes: 62 * GiB,
  score: 7300,
  facts: facts(62),
  recycleBin: true,
  binDays: 7,
  ...more,
});
const done = (more: object = {}) => ({ status: "done", searchId: "s1", releases: RELEASES, about: about(), checks: CHECKS, ...more });

let large: LargePage | "error";
let replacements: ReplacementView[];
let searchAnswer: (url: URL) => object;
let searched: string[];

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  phone.value = false;
  large = pageOf();
  replacements = [];
  searched = [];
  searchAnswer = () => done();
  localStorage.clear();
  forgetSearches();
  window.history.replaceState(null, "", "/library/space");
  const write = (real: History["pushState"]) =>
    function (this: History, ...args: Parameters<History["pushState"]>) {
      real.apply(this, args);
      window.dispatchEvent(new Event("test-address"));
    };
  vi.spyOn(window.history, "pushState").mockImplementation(write(History.prototype.pushState));
  vi.spyOn(window.history, "replaceState").mockImplementation(write(History.prototype.replaceState));
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string) => {
      const url = new URL(input, "http://aerie.test");
      if (url.pathname === "/api/library/large") return large === "error" ? json({}, 500) : json({ ...large, kind: url.searchParams.get("kind") });
      if (url.pathname === "/api/library/replacements") return json({ items: replacements });
      searched.push(url.search);
      return json(searchAnswer(url));
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const click = async (name: string | RegExp, role = "button") => {
  fireEvent.click(screen.getByRole(role, { name }));
  await wait();
};
const open = async () => {
  render(<OptimizeTab />);
  await wait();
};
const find = () => click("Find smaller ones: Far Quay");
const radio = (name: RegExp) => screen.getByRole("radio", { name });

describe("Optimize files: the list", () => {
  it("lists the titles without searching, and remembers the filter", async () => {
    await open();
    expect(screen.getByText("Far Quay")).toBeInTheDocument();
    expect(screen.getAllByText("4K Blu-ray, Dolby Vision, Dolby TrueHD Atmos")).toHaveLength(2);
    expect(searched).toEqual([]);
    fireEvent.change(screen.getByRole("combobox", { name: "Size limit" }), { target: { value: "60" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Movies or series" }), { target: { value: "series" } });
    await wait();
    expect(JSON.parse(localStorage.getItem(FILTER_KEY)!)).toEqual({ kind: "series", minGb: { movie: 60, series: 15 } });
    expect(screen.getByText(/per episode/)).toBeInTheDocument();
  });

  it("says when nothing is over the limit, what is left out, and that a list wasn't set up", async () => {
    large = pageOf({ items: [], total: 0, leftOut: { playing: 1, downloading: 0, reported: 0 }, unread: ["downloading"] });
    await open();
    expect(screen.getByText("No movies over 40 GB.")).toBeInTheDocument();
    expect(screen.getByText("1 large movie isn’t listed: 1 being watched.")).toBeInTheDocument();
    expect(screen.getByText(/couldn’t read what is downloading/)).toBeInTheDocument();
  });

  it("says that the service isn't set up", async () => {
    large = pageOf({ items: [], total: 0, configured: false });
    await open();
    expect(screen.getByText(/Movies can’t be listed/)).toBeInTheDocument();
  });

  it("offers to read a failed list again", async () => {
    large = "error";
    await open();
    expect(screen.getByRole("alert")).toHaveTextContent("The list couldn’t be read.");
    large = pageOf();
    await click("Try again");
    expect(screen.getByText("Far Quay")).toBeInTheDocument();
  });

  it("says why nothing is allowed for a file that can't be read", async () => {
    large = pageOf({ items: [movie(10, "Far Quay", 62, false)], total: 1 });
    await open();
    expect(screen.getByText(/details of this file can’t be read/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Find smaller ones/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("lists a series by season", async () => {
    large = pageOf({
      items: [
        {
          kind: "series",
          tvdbId: 20,
          title: "Harbour",
          sizeBytes: 90 * GiB,
          averageBytes: 18 * GiB,
          filesRead: true,
          seasons: [{ season: 1, fileCount: 5, facts: facts(90), score: 10 }],
        },
        { kind: "series", tvdbId: 21, title: "Unread", sizeBytes: 90 * GiB, averageBytes: 18 * GiB, filesRead: false, seasons: [] },
      ],
      total: 3,
    });
    await open();
    expect(screen.getByRole("button", { name: "Find smaller ones: Harbour, Season 1" })).toBeInTheDocument();
    expect(screen.getByText("The files of this series couldn’t be read.")).toBeInTheDocument();
    await click("Show more");
    await click("Find smaller ones: Harbour, Season 1");
    expect(searched[0]).toBe("?kind=series&id=20&season=1&check=1");
  });
});

describe("Optimize files: choosing a release", () => {
  it("preselects the highest score, and lets a lower one be chosen", async () => {
    actions.startReplacement.mockResolvedValue({ ok: true, message: "The download started." });
    await open();
    await find();
    expect(radio(/KESTREL/)).toBeChecked();
    expect(screen.getByRole("button", { name: "Replace, save 38.0 GB" })).toBeInTheDocument();
    expect(screen.getByText("Highest score")).toBeInTheDocument();
    expect(screen.getByText("Lower score than now")).toBeInTheDocument();
    expect(screen.getByText("Adds Atmos")).toBeInTheDocument();
    expect(screen.getByText("Score now 7,300")).toBeInTheDocument();
    expect(screen.getByText(/then 7 more days in the recycle bin/)).toBeInTheDocument();
    fireEvent.click(radio(/LOWTIDE/));
    await click("Replace, save 43.0 GB");
    expect(actions.startReplacement).toHaveBeenCalledWith({ searchId: "s1", index: 1 });
    expect(screen.getByText("The download started.")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  const lost = { warnings: ["Would lose German"], languages: { lost: ["German"] } };
  const unknown = { warnings: ["The release names no language"], languages: { lost: [], releaseUnknown: true as const } };

  it.each([false, true])("preselects the highest score without a language warning (phone: %s)", async (isPhone) => {
    phone.value = isPhone;
    searchAnswer = () => done({ checks: [check(0, 38, lost), check(1, 43), CHECKS[2]] });
    await open();
    await find();
    expect(radio(/LOWTIDE/)).toBeChecked();
    expect(radio(/KESTREL.*Would lose German/)).not.toBeChecked();
    expect(screen.getByText("Would lose German")).toBeInTheDocument();
    expect(screen.getByText(isPhone ? /Score 8,350, the highest/ : "Highest score")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Replace, save 43.0 GB" })).toBeInTheDocument();
  });

  it("never folds the preselected release away", async () => {
    const many = Array.from({ length: 10 }, (_, i) => release(i, 20, 100 - i, `R${i}.`));
    searchAnswer = () => done({ releases: many, checks: many.map((r, i) => check(i, 40, i < 9 ? lost : {})) });
    await open();
    await find();
    expect(radio(/R9\./)).toBeChecked();
  });

  it.each([false, true])("picks nothing when every release has a language warning (phone: %s)", async (isPhone) => {
    phone.value = isPhone;
    searchAnswer = () => done({ checks: [check(0, 38, lost), check(1, 43, unknown), CHECKS[2]] });
    await open();
    await find();
    for (const r of screen.getAllByRole("radio")) expect(r).not.toBeChecked();
    expect(screen.queryByRole("button", { name: /^Replace/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Your choice counts/)).not.toBeInTheDocument();
    expect(screen.getByText(/so none is picked. Please choose one/)).toBeInTheDocument();
    fireEvent.click(radio(/LOWTIDE/));
    await wait();
    expect(screen.getByRole("button", { name: "Replace, save 43.0 GB" })).toBeInTheDocument();
    expect(screen.queryByText(/Please choose one/)).not.toBeInTheDocument();
  });

  it.each([false, true])("shows the language warnings again and confirms them (phone: %s)", async (isPhone) => {
    phone.value = isPhone;
    searchAnswer = () => done({ checks: [check(0, 38, lost), check(1, 43)] });
    const languages = { lost: ["German"], currentUnlabelled: true as const };
    actions.startReplacement.mockResolvedValueOnce({ ok: false, message: "…", languages }).mockResolvedValue({ ok: true, message: "Started." });
    await open();
    await find();
    fireEvent.click(radio(/KESTREL/));
    await click("Replace, save 38.0 GB");
    expect(actions.startReplacement).toHaveBeenLastCalledWith({ searchId: "s1", index: 0 });
    expect(screen.getByRole("alert")).toHaveTextContent("Would lose German.");
    expect(screen.getByRole("alert")).toHaveTextContent("can’t be fully compared");
    expect(screen.getByRole("alert")).not.toHaveTextContent("can’t be brought back");
    await click("Replace anyway");
    expect(actions.startReplacement).toHaveBeenLastCalledWith({ searchId: "s1", index: 0, confirmLanguages: languages });
  });

  it("says both in one confirmation, and drops it when another release is chosen", async () => {
    actions.startReplacement.mockResolvedValue({ ok: false, message: "…", confirm: "none", languages: { lost: ["German"] } });
    await open();
    await find();
    await click("Replace, save 38.0 GB");
    expect(screen.getByRole("alert")).toHaveTextContent("Would lose German.");
    expect(screen.getByRole("alert")).toHaveTextContent("The old file can’t be brought back.");
    await click("Replace anyway");
    expect(actions.startReplacement).toHaveBeenLastCalledWith({ searchId: "s1", index: 0, confirmNoBin: true, confirmLanguages: { lost: ["German"] } });
    // By a click on the row, as well as on the radio.
    fireEvent.click(screen.getByText("LOWTIDE"));
    await wait();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await click("Replace, save 43.0 GB");
    expect(actions.startReplacement).toHaveBeenLastCalledWith({ searchId: "s1", index: 1 });
  });

  it("marks the rows as dead while a replacement starts, so they don't look pressable", async () => {
    actions.startReplacement.mockReturnValue(new Promise(() => {}));
    await open();
    await find();
    const row = () => screen.getByText("LOWTIDE").closest("tr");
    expect(row()).not.toHaveAttribute("aria-disabled");
    await click("Replace, save 38.0 GB");
    expect(row()).toHaveAttribute("aria-disabled", "true");
  });

  it("doesn't let a release that isn't allowed be picked, and links to the title's page", async () => {
    await open();
    await find();
    expect(radio(/NORTH.*Would lose Atmos/)).toBeDisabled();
    expect(screen.getByRole("link", { name: "title’s page" })).toHaveAttribute("href", "/library/movie/10");
    fireEvent.click(screen.getByRole("link", { name: "title’s page" }));
    expect(titleOriginFor("/library/movie/10")).not.toBeNull();
    await click("Cancel");
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    await click("Show the releases of Far Quay");
    expect(radio(/KESTREL/)).toBeChecked();
  });

  it("says so when nothing smaller is allowed", async () => {
    searchAnswer = () => done({ checks: [CHECKS[2]], releases: [RELEASES[2]] });
    await open();
    await find();
    expect(screen.getByText("Nothing smaller found.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Replace/ })).not.toBeInTheDocument();
  });

  it.each([
    [false, "none", /There is no recycle bin/],
    [null, "unknown", /couldn’t be checked whether there is a recycle bin/],
  ] as const)("asks before replacing without a certain recycle bin (%s)", async (recycleBin, confirm, words) => {
    searchAnswer = () => done({ about: about({ recycleBin, binDays: undefined }) });
    actions.startReplacement.mockResolvedValueOnce({ ok: false, confirm, message: "No bin." }).mockResolvedValue({ ok: true, message: "Started." });
    await open();
    await find();
    expect(screen.getByText(words)).toBeInTheDocument();
    await click("Replace, save 38.0 GB");
    expect(screen.getByRole("alert")).toHaveTextContent("The old file can’t be brought back.");
    await click("Replace anyway");
    expect(actions.startReplacement).toHaveBeenLastCalledWith({ searchId: "s1", index: 0, confirmNoBin: true });
  });

  it("shows a refusal, and offers to search again once the results are gone", async () => {
    actions.startReplacement
      .mockResolvedValueOnce({ ok: false, message: "This is already being replaced." })
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ ok: false, searchAgain: true, message: "Search again." });
    await open();
    await find();
    await click("Replace, save 38.0 GB");
    expect(screen.getByRole("alert")).toHaveTextContent("already being replaced");
    await click("Replace, save 38.0 GB");
    expect(screen.getByRole("alert")).toHaveTextContent("No answer came back");
    await click("Replace, save 38.0 GB");
    expect(screen.getByRole("alert")).toHaveTextContent("too old");
    await click("Search again: Far Quay");
    expect(radio(/KESTREL/)).toBeInTheDocument();
  });

  it("waits for a slow search, and offers to repeat a failed one", async () => {
    let calls = 0;
    searchAnswer = () => (++calls === 1 ? { status: "searching", searchId: "s1", about: about() } : { status: "failed", message: "The search failed. Please try again." });
    await open();
    await find();
    expect(screen.getByText(/Asking the indexers/)).toBeInTheDocument();
    await wait(1_000);
    expect(searched[1]).toBe("?searchId=s1&check=1");
    expect(screen.getByRole("alert")).toHaveTextContent("The search failed.");
    expect(screen.getByRole("button", { name: "Search again: Far Quay" })).toBeInTheDocument();
  });

  it("folds long lists away", async () => {
    const many = Array.from({ length: 20 }, (_, i) => release(i, 20, 100 - i, `R${i}`));
    searchAnswer = () => done({ releases: many, checks: many.map((r, i) => check(i, 40, i < 10 ? {} : { allowed: false, reasons: ["No"] })) });
    await open();
    await find();
    expect(screen.getAllByRole("radio")).toHaveLength(13);
    await click("Show 7 more");
    expect(screen.getAllByRole("radio")).toHaveLength(20);
  });
});

describe("Optimize files: several titles", () => {
  const select = () => {
    fireEvent.click(screen.getByRole("checkbox", { name: /Far Quay/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Cartographer/ }));
  };

  it("searches one after another with a pause, showing the progress", async () => {
    await open();
    select();
    await click("Find smaller ones for 2");
    expect(searched).toHaveLength(1);
    expect(screen.getByText("Searching 2 of 2…")).toBeInTheDocument();
    expect(screen.getByText("Waiting")).toBeInTheDocument();
    await wait(PAUSE_MS - 100);
    expect(searched).toHaveLength(1);
    await wait(100);
    expect(searched).toHaveLength(2);
    expect(screen.queryByText(/^Searching \d/)).not.toBeInTheDocument();
    // Results stay, folded away until asked for.
    expect(screen.getByRole("button", { name: "Show the releases of Far Quay" })).toHaveTextContent("2 smaller ones");
  });

  it("can be stopped", async () => {
    await open();
    select();
    await click("Find smaller ones for 2");
    await click("Stop");
    await wait(PAUSE_MS * 2);
    expect(searched).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Find smaller ones: Cartographer" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show the releases of Far Quay" })).toBeInTheDocument();
  });

  it("takes at most ten, and clears the selection", async () => {
    large = pageOf({ items: Array.from({ length: 11 }, (_, i) => movie(i + 1, `Film ${i + 1}`)), total: 11 });
    await open();
    screen.getAllByRole("checkbox").slice(0, 10).forEach((box) => fireEvent.click(box));
    expect(screen.getByText("10 selected, the most at a time")).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")[10]).toBeDisabled();
    await click("Clear");
    expect(screen.queryByText(/selected/)).not.toBeInTheDocument();
  });

  it("says that no more fit while ten are waiting", async () => {
    large = pageOf({ items: Array.from({ length: 11 }, (_, i) => movie(i + 1, `Film ${i + 1}`)), total: 11 });
    await open();
    screen.getAllByRole("checkbox").slice(0, 10).forEach((box) => fireEvent.click(box));
    searchAnswer = () => ({ status: "searching", searchId: "s1" });
    await click("Find smaller ones for 10");
    await click("Find smaller ones: Film 11");
    expect(screen.getByText(/10 searches are waiting/)).toBeInTheDocument();
    expect(searched.some((query) => query.includes("id=11&"))).toBe(false);
  });

  it("stops when the page is left", async () => {
    const view = render(<OptimizeTab />);
    await wait();
    select();
    await click("Find smaller ones for 2");
    view.unmount();
    await wait(PAUSE_MS * 2);
    expect(searched).toHaveLength(1);
  });
});

describe("Optimize files: replacements", () => {
  const item = (more: Partial<ReplacementView>): ReplacementView => ({
    id: 1,
    source: "release",
    kind: "movie",
    externalId: 12,
    title: "Salt Meridian",
    season: null,
    episodes: null,
    state: "done",
    reason: null,
    keep: true,
    oldText: "4K",
    newText: "4K WEB-DL",
    oldNames: [],
    oldSizeBytes: 85 * GiB,
    newSizeBytes: 25 * GiB,
    score: 1,
    oldFile: "bin",
    may: { retryImport: false, allowUpgrades: true, restore: false },
    createdAt: "2026-01-01T00:00:00Z",
    finishedAt: null,
    ...more,
  });

  it("keeps finished ones visible with their state and actions", async () => {
    replacements = [item({}), item({ id: 2, state: "attention", keep: false, reason: "It wasn’t imported.", may: { retryImport: true, allowUpgrades: false, restore: false } })];
    await open();
    expect(screen.getByText("Replaced, 60.0 GB saved")).toBeInTheDocument();
    expect(screen.getByText("This version is kept")).toBeInTheDocument();
    expect(screen.getByText("Needs a look")).toBeInTheDocument();
    expect(screen.getByText("It wasn’t imported.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Allow upgrades again" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try the import again" })).toBeInTheDocument();
  });

  it("offers to bring the old version back, and asks first", async () => {
    actions.restoreReplaced.mockResolvedValue({ ok: false, message: "The old file isn’t in the recycle bin any more." });
    replacements = [item({ may: { retryImport: false, allowUpgrades: true, restore: true } })];
    await open();
    await click("Bring back the old version");
    const dialog = screen.getByRole("dialog", { name: "Bring back the old version" });
    expect(actions.restoreReplaced).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Bring it back" }));
    await wait();
    expect(actions.restoreReplaced).toHaveBeenCalledWith(1);
    expect(screen.getByText("The old file isn’t in the recycle bin any more.")).toBeInTheDocument();
  });

  it("words a restored version as such", async () => {
    replacements = [item({ source: "restore", keep: false, oldSizeBytes: 90 * GiB, oldFile: "bin" })];
    await open();
    expect(screen.getByText("Old version brought back")).toBeInTheDocument();
    expect(screen.getByText("The old file is in the recycle bin.")).toBeInTheDocument();
  });

  it("doesn't offer a title that is being replaced, and reads the list again once that ends", async () => {
    replacements = [item({ externalId: 10, title: "Far Quay", state: "downloading" })];
    await open();
    expect(screen.getByText("Being replaced")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Find smaller ones: Far Quay" })).not.toBeInTheDocument();
    replacements = [item({ externalId: 10 })];
    large = pageOf({ items: [], total: 0 });
    await wait(10_000);
    expect(screen.getByText("No movies over 40 GB.")).toBeInTheDocument();
  });
});

describe("Optimize files: a link to a title", () => {
  it("opens the title and searches, also when it isn't in the list, and replaces nothing", async () => {
    window.history.replaceState(null, "", "/library/space?tab=optimize&find=movie:99");
    searchAnswer = () => done({ about: about({ title: "Little One" }) });
    await open();
    expect(searched).toEqual(["?kind=movie&id=99&check=1"]);
    expect(window.location.search).toBe("?tab=optimize&open=movie%3A99");
    expect(screen.getByText("Little One")).toBeInTheDocument();
    expect(radio(/KESTREL/)).toBeChecked();
    expect(actions.startReplacement).not.toHaveBeenCalled();
  });
});

describe("Optimize files: review findings", () => {
  it("folds a linked title that isn't listed away again", async () => {
    window.history.replaceState(null, "", findHref({ kind: "movie", tmdbId: 99 }));
    await open();
    expect(radio(/KESTREL/)).toBeInTheDocument();
    await click("Cancel");
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    await click("Show the releases");
    expect(radio(/KESTREL/)).toBeInTheDocument();
  });

  it("adds no second history entry when searching again on an open page", async () => {
    phone.value = true;
    searchAnswer = () => ({ status: "failed", message: "Broken." });
    await open();
    await find();
    await click("Search again: Far Quay");
    expect(window.history.pushState).toHaveBeenCalledTimes(1);
  });

  it("keeps what didn't fit selected, and says so", async () => {
    large = pageOf({ items: Array.from({ length: 12 }, (_, i) => movie(i + 1, `Film ${i + 1}`)), total: 12 });
    searchAnswer = () => ({ status: "searching", searchId: "s1" });
    await open();
    for (const name of [/Film 11 /, /Film 12 /]) fireEvent.click(screen.getByRole("checkbox", { name }));
    await click("Find smaller ones for 2");
    const nine = screen.getAllByRole("checkbox").slice(0, 9);
    nine.forEach((box) => fireEvent.click(box));
    await click("Find smaller ones for 9");
    expect(screen.getByText("1 didn’t fit: at most 10 searches at a time. It stays selected.")).toBeInTheDocument();
    expect(screen.getByText("1 selected")).toBeInTheDocument();
  });
});

describe("Optimize files: coming from \"By person\"", () => {
  it.each([false, true])("opens the title of the link and searches it (phone: %s)", async (isPhone) => {
    phone.value = isPhone;
    // The address "Find smaller ones" there leads to.
    window.history.replaceState(null, "", findHref({ kind: "movie", tmdbId: 10 }));
    await open();
    expect(searched).toEqual(["?kind=movie&id=10&check=1"]);
    expect(radio(/KESTREL/)).toBeChecked();
    expect(actions.startReplacement).not.toHaveBeenCalled();
  });
});

describe("Optimize files: on a phone", () => {
  it("gives a title a page of its own, in the address, with cards", async () => {
    phone.value = true;
    await open();
    await find();
    expect(window.location.search).toBe("?open=movie%3A10");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText("Cartographer")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Far Quay" })).toBeInTheDocument();
    expect(screen.getByText("62.0 GB now")).toBeInTheDocument();
    const list = screen.getByRole("list");
    expect(within(list).getByText("Score 8,350, the highest")).toBeInTheDocument();
    expect(within(list).getByText("Score 7,150, lower than now")).toBeInTheDocument();
    expect(within(list).getByText("Would lose Atmos")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => window.history.replaceState(null, "", "/library/space"));
    await click("Free up space");
    expect(back).toHaveBeenCalled();
    expect(screen.getByText("Cartographer")).toBeInTheDocument();
  });

  it("names nothing for an address without a search", async () => {
    phone.value = true;
    window.history.replaceState(null, "", "/library/space?open=movie:99");
    await open();
    expect(screen.getByRole("heading", { name: "This title" })).toBeInTheDocument();
    expect(searched).toEqual([]);
  });

  it("looks a linked title up before it has a name", async () => {
    phone.value = true;
    window.history.replaceState(null, "", "/library/space?find=series:20:2");
    searchAnswer = () => ({ status: "searching", searchId: "s1" });
    await open();
    expect(screen.getByRole("heading", { name: "Looking it up…" })).toBeInTheDocument();
    expect(screen.getByText("Season 2")).toBeInTheDocument();
    await click("Free up space");
    expect(window.location.search).toBe("");
  });
});
