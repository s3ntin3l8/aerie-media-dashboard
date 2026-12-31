import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import React from "react";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { EarlierList as List, EarlierRequest } from "@/lib/media/earlierTypes";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: viewer.levels }) }));

import { EarlierList } from "@/components/views/requests/EarlierList";
import { EarlierView, TITLE_WAIT_MS } from "@/components/views/requests/EarlierView";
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

describe("EarlierView", () => {
  it("shows who asked, how it ended and who decided, and reads on without doubles", async () => {
    render(<EarlierView />);
    expect(await screen.findByRole("link", { name: "One" })).toHaveAttribute("href", expect.stringContaining("/library/movie/1"));
    expect(screen.getByText("Approved by Kim.")).toBeInTheDocument();
    expect(screen.getAllByText("Asked by Sam.")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Earlier" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: "Yours" })).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Show more" })));
    expect(shown()).toEqual(["One Movie, 2025", "Two Movie, 2025", "Three Movie, 2025"]);
    expect(screen.getByText("Removed since")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
    expect(urls).toEqual(["/api/requests/earlier?scope=all", "/api/requests/earlier?scope=all&from=2"]);
  });

  it("asks the server for a person and, after a pause, for a title", async () => {
    vi.useFakeTimers();
    render(<EarlierView />);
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

  it("says when it can't be read, at first and further on", async () => {
    answer = () => new Response("", { status: 500 });
    const first = render(<EarlierView />);
    expect(await screen.findByText("The earlier requests can’t be read right now.")).toBeInTheDocument();
    first.unmount();
    answer = (url) => (url.searchParams.get("from") ? new Response("", { status: 500 }) : { items: [row("One")], ok: true, linked: true, next: 1 });
    render(<EarlierView />);
    const more = await screen.findByRole("button", { name: "Show more" });
    await act(async () => fireEvent.click(more));
    expect(screen.getByText("No more could be read. Please try again.")).toBeInTheDocument();
    expect(shown()).toHaveLength(1);
  });
});

describe("EarlierList", () => {
  it("says it can't be read when there is no answer at all", async () => {
    answer = () => {
      throw new Error("offline");
    };
    render(<EarlierView />);
    expect(await screen.findByText("The earlier requests can’t be read right now.")).toBeInTheDocument();
  });

  it("has a place for a row's action", () => {
    const earlier: Earlier = { data: { items: [row("os-3", { state: "approved" })], ok: true, linked: true }, busy: false, failed: false, more: () => {} };
    render(<EarlierList earlier={earlier} action={(r) => <button type="button">{`${r.id} ${r.state}`}</button>} />);
    expect(screen.getByRole("button", { name: "os-3 approved" })).toBeInTheDocument();
  });
});
