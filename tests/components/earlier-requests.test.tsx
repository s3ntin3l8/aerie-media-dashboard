import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, act, within } from "@testing-library/react";
import { okRegion, render } from "../messages";
import React from "react";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { EarlierList as List, EarlierRequest } from "@/lib/media/earlierTypes";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: viewer.levels, setModalOpen: () => {} }) }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/components/portal/DataProvider", () => ({ useRefresh: () => refresh }));
vi.mock("@/components/hooks/useVisibleServices", () => ({ useVisibleServices: () => [{ id: "overseerr", name: "Overseerr" }] }));
const remove = vi.hoisted(() => vi.fn());
vi.mock("@/app/(portal)/requests/actions", () => ({ deleteRequest: remove }));

import { EarlierList } from "@/components/views/requests/EarlierList";
import { EveryoneView, TITLE_WAIT_MS } from "@/components/views/requests/EveryoneView";
import type { Earlier } from "@/components/views/requests/useEarlier";

const row = (id: string, over: Partial<EarlierRequest> = {}): EarlierRequest => ({ id, title: id, kind: "movie", year: 2025, tmdbId: 1, state: "here", askedBy: "Sam", ...over });
let answer: (url: URL) => List | Response;
const urls: string[] = [];

beforeEach(() => {
  viewer.levels = { ...NO_LEVELS, approvals: "read", library: "read" };
  urls.length = 0;
  answer = (url) =>
    url.searchParams.get("from")
      ? { items: [row("Two"), row("Three", { state: "removed" })], ok: true, linked: true }
      : { items: [row("One", { decidedBy: "Kim" }), row("Two")], ok: true, linked: true, next: 2, people: [{ id: 7, name: "Sam" }] };
  vi.stubGlobal("fetch", async (input: string) => {
    urls.push(input);
    const out = answer(new URL(input, "http://x"));
    return out instanceof Response ? out : new Response(JSON.stringify(out));
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const shown = () => screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);

describe("EveryoneView", () => {
  it("shows who asked, how it ended and who decided, and reads on without doubles", async () => {
    render(<EveryoneView />);
    expect(await screen.findByRole("link", { name: "One" })).toHaveAttribute("href", expect.stringContaining("/library/movie/1"));
    expect(screen.getByText("Approved by Kim.")).toBeInTheDocument();
    expect(screen.getAllByText("Asked by Sam.")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Everyone" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: "Yours" })).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Show more" })));
    expect(shown()).toEqual(["One Movie, 2025", "Two Movie, 2025", "Three Movie, 2025"]);
    expect(screen.getByText("Removed since")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
    expect(urls).toEqual(["/api/requests/earlier?scope=all", "/api/requests/earlier?scope=all&from=2"]);
  });

  it("asks the server for a person and, after a pause, for a title", async () => {
    vi.useFakeTimers();
    render(<EveryoneView />);
    await act(async () => {});
    await act(async () => fireEvent.change(screen.getByLabelText("Person"), { target: { value: "7" } }));
    expect(urls.at(-1)).toBe("/api/requests/earlier?scope=all&person=7");
    answer = () => ({ items: [], ok: true, linked: true });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: " tin " } });
    await act(async () => vi.advanceTimersByTime(TITLE_WAIT_MS));
    expect(urls.at(-1)).toBe("/api/requests/earlier?scope=all&person=7&title=tin");
    expect(screen.getByText("Nothing found.")).toBeInTheDocument();
    // The people stay although this answer has none.
    expect(within(screen.getByLabelText("Person")).getByRole("option", { name: "Sam" })).toBeInTheDocument();
  });

  it("reads on with both places", async () => {
    answer = (url) =>
      url.searchParams.get("removedFrom")
        ? { items: [row("Two")], ok: true, linked: true }
        : { items: [row("One")], ok: true, linked: true, next: 3, nextRemoved: 2 };
    render(<EveryoneView />);
    const more = await screen.findByRole("button", { name: "Show more" });
    await act(async () => fireEvent.click(more));
    expect(urls.at(-1)).toBe("/api/requests/earlier?scope=all&from=3&removedFrom=2");
    expect(shown()).toHaveLength(2);
  });

  it("says when it can't be read, at first and further on", async () => {
    answer = () => new Response("", { status: 500 });
    const first = render(<EveryoneView />);
    expect(await screen.findByText("The requests can’t be read right now.")).toBeInTheDocument();
    first.unmount();
    answer = (url) => (url.searchParams.get("from") ? new Response("", { status: 500 }) : { items: [row("One")], ok: true, linked: true, next: 1 });
    render(<EveryoneView />);
    const more = await screen.findByRole("button", { name: "Show more" });
    await act(async () => fireEvent.click(more));
    expect(screen.getByText("No more could be read. Please try again.")).toBeInTheDocument();
    expect(shown()).toHaveLength(1);
  });
});

describe("removing from everyone’s list", () => {
  const list = () => ({ items: [row("Going", { state: "approved" }), row("Here"), row("No", { state: "declined" }), row("Some", { state: "partial" })], ok: true, linked: true, next: 4 });
  const button = () => screen.queryByRole("button", { name: /^Remove request/ });

  beforeEach(() => {
    remove.mockReset();
    refresh.mockClear();
    answer = (url) => (url.searchParams.get("from") ? { items: [], ok: true, linked: true } : list());
  });

  it("offers no button without `library` write", async () => {
    render(<EveryoneView />);
    await screen.findByRole("link", { name: "Going" });
    expect(button()).toBeNull();
  });

  it("offers it for an approved request only, asks first and takes the entry out", async () => {
    viewer.levels = { ...NO_LEVELS, approvals: "read", library: "write" };
    remove.mockResolvedValue({ ok: true, message: "Request removed" });
    render(<EveryoneView />);
    await screen.findByRole("link", { name: "Going" });
    expect(screen.getAllByRole("button", { name: /^Remove request/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Remove request for Going" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("in Overseerr too");
    expect(dialog).toHaveTextContent("A download that is already running isn’t stopped.");
    expect(dialog).toHaveTextContent("Nothing in the library is deleted.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(remove).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Remove request for Going" }));
    await act(async () => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove request" })));
    expect(remove).toHaveBeenCalledWith("Going");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("link", { name: "Going" })).toBeNull();
    expect(okRegion()).toHaveTextContent("Request removed");
    expect(refresh).toHaveBeenCalled();
    // One fewer before the place to read on from.
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Show more" })));
    expect(urls.at(-1)).toBe("/api/requests/earlier?scope=all&from=3");
  });

  it("says nothing is left after the last one, and takes the message away", async () => {
    viewer.levels = { ...NO_LEVELS, approvals: "read", library: "write" };
    remove.mockResolvedValue({ ok: true, message: "Request removed" });
    answer = () => ({ items: [row("Going", { state: "approved" })], ok: true, linked: true });
    render(<EveryoneView />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove request for Going" }));
    vi.useFakeTimers();
    await act(async () => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove request" })));
    expect(screen.getByText("Nothing left here.")).toBeInTheDocument();
    await act(async () => vi.advanceTimersByTime(4000));
    expect(okRegion()).toBeEmptyDOMElement();
  });

  it("keeps the entry and shows why when it fails", async () => {
    viewer.levels = { ...NO_LEVELS, approvals: "read", library: "write" };
    remove.mockResolvedValueOnce({ ok: false, message: "No luck." }).mockRejectedValueOnce(new Error("offline"));
    render(<EveryoneView />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove request for Going" }));
    const go = () => act(async () => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove request" })));
    await go();
    expect(screen.getByRole("alert")).toHaveTextContent("No luck.");
    await go();
    expect(screen.getByRole("alert")).toHaveTextContent("The request could not be removed. Please try again.");
    expect(screen.getByRole("link", { name: "Going" })).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("EarlierList", () => {
  it("says it can't be read when there is no answer at all", async () => {
    answer = () => {
      throw new Error("offline");
    };
    render(<EveryoneView />);
    expect(await screen.findByText("The requests can’t be read right now.")).toBeInTheDocument();
  });

  it("has a place for a row's action", () => {
    const earlier: Earlier = { data: { items: [row("os-3", { state: "approved" })], ok: true, linked: true }, busy: false, failed: false, more: () => {}, drop: () => {} };
    render(<EarlierList earlier={earlier} action={(r) => <button type="button">{`${r.id} ${r.state}`}</button>} />);
    expect(screen.getByRole("button", { name: "os-3 approved" })).toBeInTheDocument();
  });
});

describe("where everyone's requests stand", () => {
  const standing = (id: string, s: EarlierRequest["standing"], over: Partial<EarlierRequest> = {}) => row(id, { state: "approved", standing: s, ...over });

  it("says it in the words of one's own requests", async () => {
    answer = () => ({
      ok: true,
      linked: true,
      items: [
        standing("Coming", { state: "downloading", pct: 62 }),
        standing("Queued", { state: "downloading" }),
        standing("Sought", { state: "looking" }),
        standing("Rare", { state: "hard" }),
        standing("Later", { state: "release", releaseDay: "2027-02-05" }),
        standing("Undated", { state: "release" }),
        standing("Some", { state: "partial", episodes: { have: 6, total: 10 } }),
        standing("Done", { state: "ready" }, { state: "here" }),
        standing("No", { state: "declined" }, { state: "declined" }),
        standing("Stuck", { state: "stuck" }),
        standing("Plain", { state: "approved" }),
        standing("Few", { state: "partial" }),
        row("Gone", { state: "removed" }),
      ],
    });
    render(<EveryoneView />);
    await screen.findByRole("link", { name: "Coming" });
    const lines = screen.getAllByRole("listitem").map((li) => li.querySelector(".earlier-end")?.textContent);
    expect(lines).toEqual(["On its way, 62%", "On its way", "Still looking for it", "Still looking for it", "Comes out on 5 February", "Not out yet", "6 of 10 episodes ready", "Ready", "Declined", "Taking longer than expected", "Approved", "Some episodes ready", "Removed since"]);
  });

  it("marks one's own, and says when the status isn't certain, also when only a later page finds out", async () => {
    answer = (url) =>
      url.searchParams.get("from")
        ? { items: [], ok: true, linked: true, uncertain: true }
        : { items: [row("Mine", { mine: true, askedAt: "2027-01-01T10:00:00Z" })], ok: true, linked: true, next: 1 };
    render(<EveryoneView />);
    expect(await screen.findByText("You asked on 1 January 2027.")).toBeInTheDocument();
    expect(screen.queryByText(/Asked by/)).toBeNull();
    expect(screen.queryByText(/isn’t certain/)).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Show more" })));
    expect(screen.getByText(/status isn’t certain/)).toBeInTheDocument();
  });

  it("has chips that keep the status in the address, with the current one marked", async () => {
    render(<EveryoneView status="ready" />);
    await screen.findByRole("link", { name: "One" });
    const chips = within(screen.getByRole("navigation", { name: "Status" })).getAllByRole("link");
    expect(chips.map((c) => [c.textContent, c.getAttribute("href"), c.getAttribute("aria-current")])).toEqual([
      ["All", "/requests?view=everyone", null],
      ["On their way", "/requests?view=everyone&status=way", null],
      ["Ready", "/requests?view=everyone&status=ready", "page"],
      ["Declined", "/requests?view=everyone&status=declined", null],
    ]);
    expect(urls[0]).toBe("/api/requests/earlier?scope=all&status=ready");
  });

  it("reads anew for another status, with person and title kept", async () => {
    vi.useFakeTimers();
    const view = render(<EveryoneView />);
    await act(async () => {});
    await act(async () => fireEvent.change(screen.getByLabelText("Person"), { target: { value: "7" } }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "tin" } });
    await act(async () => vi.advanceTimersByTime(TITLE_WAIT_MS));
    answer = () => ({ items: [], ok: true, linked: true });
    await act(async () => view.rerender(<EveryoneView status="way" />));
    expect(urls.at(-1)).toBe("/api/requests/earlier?scope=all&person=7&title=tin&status=way");
    expect(screen.getByText("Nothing found.")).toBeInTheDocument();
  });
});
