import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, within, cleanup } from "@testing-library/react";
import React from "react";
import type { RemoveUnwatchedResult, UnwatchedPage, UnwatchedTitle } from "@/lib/media/unwatchedTypes";

const removeUnwatched = vi.hoisted(() => vi.fn());
const markLeaving = vi.hoisted(() => vi.fn());
const unmarkLeaving = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
const reloadIfStale = vi.hoisted(() => vi.fn());
vi.mock("@/app/(portal)/library/space/actions", () => ({ removeUnwatched, markLeaving, unmarkLeaving }));
vi.mock("@/components/portal/DataProvider", () => ({ useRefresh: () => refresh }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: {}, setModalOpen: vi.fn() }) }));
vi.mock("@/components/title/TitleLink", () => ({ TitleLink: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }));
vi.mock("@/lib/reloadIfStale", () => ({ reloadIfStale }));

import { UnwatchedTab } from "@/components/space/UnwatchedTab";

const GiB = 1024 ** 3;
const title = (id: number, name: string, gib: number, more: Partial<UnwatchedTitle> = {}): UnwatchedTitle => ({
  kind: "movie",
  externalId: id,
  title: name,
  year: 2020,
  sizeBytes: gib * GiB,
  lastPlayed: null,
  added: "2024-03-05T00:00:00Z",
  ...more,
});
const A = title(1, "Alpha", 40, { askedBy: "Ada" });
const B = title(2, "Beta", 30, { kind: "series", lastPlayed: "2025-01-10T00:00:00Z" });
const C = title(3, "Gamma", 2);

const page = (items: UnwatchedTitle[], more: Partial<UnwatchedPage> = {}): UnwatchedPage => ({
  items,
  total: items.length,
  totalBytes: items.reduce((n, t) => n + t.sizeBytes, 0),
  page: 1,
  pageSize: 25,
  history: { known: true, since: "2023-01-01" },
  leftOut: { playing: 0, downloading: 0, requested: 0, reported: 0, protected: 0, replacing: 0 },
  unknown: 0,
  unchecked: [],
  ...more,
});

let pages: UnwatchedPage[];
let bins: unknown;
let listStatus: number;
const fetchMock = vi.fn(async (url: string) => {
  if (url.endsWith("/bins")) return bins === null ? new Response(null, { status: 500 }) : Response.json(bins);
  const at = Number(new URL(url, "http://x").searchParams.get("page"));
  return new Response(JSON.stringify(pages[at - 1]), { status: listStatus });
});

const done = (t: UnwatchedTitle, status = "removed", more: object = {}): RemoveUnwatchedResult =>
  ({ ok: true, results: [{ kind: t.kind, externalId: t.externalId, status, ...more }] }) as never;

const flush = () => act(async () => {});
const show = async () => {
  render(<UnwatchedTab />);
  await flush();
};
const pick = (name: string) => fireEvent.click(screen.getByRole("checkbox", { name: `Select ${name}` }));
const openDialog = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  await flush();
  return screen.getByRole("dialog");
};
const confirm = async () => {
  fireEvent.click(screen.getByRole("button", { name: /^Delete / }));
  await flush();
};

beforeEach(() => {
  pages = [page([A, B, C])];
  bins = { movie: true, series: true };
  listStatus = 200;
  removeUnwatched.mockReset();
  markLeaving.mockReset();
  unmarkLeaving.mockReset().mockResolvedValue({ ok: true });
  refresh.mockReset();
  reloadIfStale.mockReset();
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Not watched for long", () => {
  it("shows each title with nothing preselected, and totals what is selected", async () => {
    await show();
    expect(screen.getAllByText("Never watched")).toHaveLength(2);
    expect(screen.getByText("Last watched January 2025")).toBeInTheDocument();
    expect(screen.getAllByText("Here since March 2024")).toHaveLength(3);
    expect(screen.getByText("Asked for by Ada")).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox").every((c) => !(c as HTMLInputElement).checked)).toBe(true);
    expect(screen.getByRole("button", { name: "Remove" })).toBeDisabled();
    pick("Alpha");
    pick("Beta");
    expect(screen.getByText("2 selected, 70 GB")).toBeInTheDocument();
    pick("Beta");
    expect(screen.getByText("1 selected, 40 GB")).toBeInTheDocument();
  });

  it("says why nothing is suggested, and what was left out", async () => {
    pages = [page([], { history: { known: false, why: "untracked" }, leftOut: { playing: 2, downloading: 0, requested: 1, reported: 0, protected: 0, replacing: 0 }, unknown: 1, unchecked: ["requests"] })];
    await show();
    expect(screen.getByText(/what some people watch isn’t kept/)).toBeInTheDocument();
    expect(screen.getByText(/requests can’t all be read/)).toBeInTheDocument();
    expect(screen.getByText("Left out: 2 playing and 1 asked for.")).toBeInTheDocument();
    expect(screen.getByText(/1 title isn’t listed/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
  });

  it("tells a short history apart from a library that is all watched", async () => {
    pages = [page([])];
    await show();
    expect(screen.getByText(/Everything here has been watched/)).toBeInTheDocument();
    cleanup();
    pages = [page([], { history: { known: true, since: new Date().toISOString() } })];
    await show();
    expect(screen.getByText(/doesn’t go back 12 months/)).toBeInTheDocument();
    cleanup();
    pages = [page([], { empty: true })];
    await show();
    expect(screen.getByText("There are no movies or series to look at yet.")).toBeInTheDocument();
  });

  it("keeps the results on screen when the list can't be read again", async () => {
    await show();
    pick("Alpha");
    removeUnwatched.mockResolvedValueOnce(done(A));
    await openDialog();
    listStatus = 500;
    await confirm();
    expect(within(screen.getByRole("dialog")).getByText("Removed 1 of 1 title.")).toBeInTheDocument();
    expect(screen.getByText(/These titles can’t be read right now/)).toBeInTheDocument();
  });

  it("offers to try again when the list can't be read", async () => {
    listStatus = 500;
    await show();
    listStatus = 200;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await flush();
    expect(screen.getByText("Alpha")).toBeInTheDocument();
  });

  it("keeps the selection when more is shown", async () => {
    pages = [page([A, B], { total: 3 }), page([C], { total: 3, page: 2 })];
    await show();
    pick("Alpha");
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    await flush();
    expect(screen.getByText("Gamma")).toBeInTheDocument();
    expect(screen.getByText("1 selected, 40 GB")).toBeInTheDocument();
  });

  it("names every title and the total, and says what happens to the files per service", async () => {
    bins = { movie: true, series: false };
    await show();
    pick("Alpha");
    pick("Beta");
    const dialog = await openDialog();
    expect(within(dialog).getByText("Alpha (2020)")).toBeInTheDocument();
    expect(within(dialog).getByText("Beta (2020)")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Delete 2 titles, 70 GB" })).toBeInTheDocument();
    expect(within(dialog).getByText(/Movies: The files go to the recycle bin\. Series: There is no recycle bin/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Space may only be freed later/)).toBeInTheDocument();
    expect(within(dialog).getByRole("switch")).not.toBeChecked();
  });

  it("can't remove when the recycle bins can't be asked, and tries again", async () => {
    bins = null;
    await show();
    pick("Alpha");
    await openDialog();
    expect(screen.queryByRole("button", { name: /^Delete / })).toBeNull();
    bins = { movie: null };
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await flush();
    expect(screen.getByText(/couldn’t be checked whether there is a recycle bin/)).toBeInTheDocument();
  });

  it("sends one title at a time and lists what happened to each, then reads the list again", async () => {
    await show();
    pick("Alpha");
    pick("Beta");
    removeUnwatched.mockResolvedValueOnce(done(A)).mockResolvedValueOnce(done(B, "skipped", { message: "It is playing." }));
    await openDialog();
    fireEvent.click(screen.getByRole("switch"));
    pages = [page([B, C])];
    await confirm();
    expect(removeUnwatched.mock.calls.map((c) => c[0])).toEqual([
      { titles: [{ kind: "movie", externalId: 1 }], exclude: true, bins },
      { titles: [{ kind: "series", externalId: 2 }], exclude: true, bins },
    ]);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Removed 1 of 2 titles.")).toBeInTheDocument();
    expect(within(dialog).getByText("Skipped. It is playing.")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    // What is gone left the selection; what stayed is still selected.
    expect(screen.queryByText("Alpha")).toBeNull();
    expect(screen.getByText("1 selected, 30 GB")).toBeInTheDocument();
  });

  it.each([
    ["the recycle bin changed", () => removeUnwatched.mockResolvedValueOnce({ ...done(A, "skipped", { message: "Bin changed." }), stopped: true }), "Not sent. Bin changed."],
    ["no answer came back", () => removeUnwatched.mockRejectedValueOnce(new Error("network")), "Not sent"],
    ["the action refuses", () => removeUnwatched.mockResolvedValueOnce({ ok: false, message: "You may not change the library." }), "Not sent"],
  ])("sends nothing more when %s", async (_, arrange, words) => {
    await show();
    pick("Alpha");
    pick("Beta");
    arrange();
    await openDialog();
    await confirm();
    expect(removeUnwatched).toHaveBeenCalledTimes(1);
    expect(within(screen.getByRole("dialog")).getByText(words)).toBeInTheDocument();
  });

  it("only stops after the current title when closed while it runs", async () => {
    await show();
    pick("Alpha");
    pick("Beta");
    let answer!: (r: RemoveUnwatchedResult) => void;
    removeUnwatched.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await openDialog();
    await confirm();
    expect(screen.getByText(/Removing 1 of 2/)).toBeInTheDocument();
    const leaving = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop after this one" })).toHaveAttribute("aria-busy", "true");
    await act(async () => answer(done(A)));
    expect(removeUnwatched).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Not sent")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sends nothing more once it is gone from the screen", async () => {
    const view = render(<UnwatchedTab />);
    await flush();
    pick("Alpha");
    pick("Beta");
    let answer!: (r: RemoveUnwatchedResult) => void;
    removeUnwatched.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await openDialog();
    await confirm();
    view.unmount();
    await act(async () => answer(done(A)));
    expect(removeUnwatched).toHaveBeenCalledTimes(1);
  });
});

describe("Leaving soon", () => {
  const press = async (name: string | RegExp) => {
    fireEvent.click(screen.getByRole("button", { name }));
    await flush();
  };
  const answer = (status: "marked" | "skipped", message?: string) => ({ ok: true, results: [{ kind: "movie", externalId: 1, status, message }] });

  it("marks the selected ones one at a time and says which weren't", async () => {
    await show();
    expect(screen.getByRole("button", { name: "Mark as leaving soon" })).toBeDisabled();
    pick("Alpha");
    pick("Gamma");
    markLeaving.mockResolvedValueOnce(answer("marked")).mockResolvedValueOnce(answer("skipped", "It is protected."));
    await press("Mark as leaving soon");
    expect(markLeaving).toHaveBeenCalledTimes(2);
    expect(screen.getByText("1 title is marked as leaving soon.")).toBeInTheDocument();
    expect(screen.getByText("Gamma: not marked. It is protected.")).toBeInTheDocument();
    expect(screen.getByText("1 selected, 2 GB")).toBeInTheDocument();
  });

  it("stops at a refusal, and says when no answer came", async () => {
    await show();
    pick("Alpha");
    markLeaving.mockResolvedValueOnce({ ok: false, message: "You may not change the library." });
    await press("Mark as leaving soon");
    expect(screen.getByText("You may not change the library.")).toBeInTheDocument();
    markLeaving.mockRejectedValueOnce(new Error("lost"));
    await press("Mark as leaving soon");
    expect(screen.getByText(/No answer came back/)).toBeInTheDocument();
    expect(reloadIfStale).toHaveBeenCalled();
  });

  it("shows the date or that nobody asked, and takes a title off, also one no longer suggested", async () => {
    pages = [
      page([{ ...A, leaving: { until: "2027-01-14T00:00:00Z", expired: false } }, { ...C, leaving: { until: "2026-01-01T00:00:00Z", expired: true } }], {
        marked: [{ kind: "series", externalId: 9, title: "Delta", until: "2027-01-20T00:00:00Z", expired: false }],
      }),
    ];
    await show();
    expect(screen.getByText(/Leaving soon, until 14 January/)).toBeInTheDocument();
    expect(screen.getByText(/Nobody asked to keep it/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Also marked as leaving soon" })).toBeInTheDocument();
    await press("Take off “Leaving soon”: Delta");
    expect(unmarkLeaving).toHaveBeenCalledWith({ kind: "series", externalId: 9 });
    expect(screen.getByText("Delta is no longer marked.")).toBeInTheDocument();
    unmarkLeaving.mockResolvedValueOnce({ ok: false, message: "That couldn’t be taken off." });
    await press("Take off “Leaving soon”: Alpha");
    expect(screen.getByText("That couldn’t be taken off.")).toBeInTheDocument();
  });
});
