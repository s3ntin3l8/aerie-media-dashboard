import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import React from "react";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels }));
const data = vi.hoisted(() => ({ requests: [], upcoming: [], discover: null, nowPlaying: [], services: [] as unknown[] }));
const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("@/app/(portal)/announcements/actions", () => ({ createAnnouncement: vi.fn(), updateAnnouncement: vi.fn(), endAnnouncement: vi.fn(), hideAnnouncement: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ user: { id: "me" }, levels: viewer.levels }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data, useSnapshot: (pick: (s: unknown) => unknown) => pick(data), useRefresh: () => vi.fn() }));
const sent = vi.hoisted(() => ({ result: { ok: true, message: "", autoApproved: false } }));
vi.mock("@/app/(portal)/admin/actions", () => ({}));
vi.mock("@/components/requests/RequestDialog", () => ({
  RequestDialog: ({ target, onSent }: { target: { title: string }; onSent: (r: unknown) => void }) => (
    <div role="dialog" aria-label={target.title}>
      <button onClick={() => onSent(sent.result)}>send</button>
    </div>
  ),
}));

import { Discover } from "@/components/views/Discover";
import { SEARCH_WAIT_MS } from "@/components/views/discover/useSearch";

const title = (id: string, name: string, over: Record<string, unknown> = {}) => ({ id, title: name, kind: "movie", year: 2025, rating: 7, state: null, overview: "", ...over });
const RESULTS = [
  title("1", "Here", { state: "available", quality: "4K", plexUrl: "https://app.plex.tv/x" }),
  title("2", "Some", { kind: "series", state: "partial", episodes: { have: 6, total: 10 }, jellyfinItemId: "j1" }),
  title("3", "Coming", { state: "approved", progress: 64 }),
  title("4", "Waiting", { state: "pending" }),
  title("5", "Missing"),
];

type Reply = { resolve: (body: unknown, status?: number) => void; q: string };
let replies: Reply[] = [];
const fetchMock = vi.fn((url: string) => {
  if (!url.startsWith("/api/discover?")) return Promise.resolve(new Response("[]"));
  return new Promise<Response>((resolve) => {
    replies.push({ q: new URL(url, "http://x").searchParams.get("q")!, resolve: (body, status = 200) => resolve(new Response(JSON.stringify(body), { status })) });
  });
});

const wait = () => act(async () => vi.advanceTimersByTimeAsync(SEARCH_WAIT_MS));
const type = (value: string) => fireEvent.change(screen.getByRole("searchbox"), { target: { value } });
const reply = async (i: number, body: unknown, status?: number) => act(async () => replies[i].resolve(body, status));
const row = (name: string) => within(screen.getByRole("heading", { level: 2, name }).closest("li")!);

beforeEach(() => {
  vi.useFakeTimers();
  viewer.levels = { ...NO_LEVELS, requests: "write", library: "read" };
  data.services = [];
  replies = [];
  fetchMock.mockClear();
  nav.push.mockClear();
  sent.result = { ok: true, message: "", autoApproved: false };
  vi.stubGlobal("fetch", fetchMock);
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function searched(results: unknown[] = RESULTS) {
  const view = render(<Discover />);
  type("night");
  await wait();
  await reply(0, results);
  return view;
}

describe("Discover search", () => {
  it("waits for typing to pause and keeps the text in ?q=", async () => {
    render(<Discover />);
    type("ni");
    await act(async () => vi.advanceTimersByTimeAsync(SEARCH_WAIT_MS - 1));
    type("night");
    expect(window.location.search).toBe("?q=night");
    await act(async () => vi.advanceTimersByTimeAsync(SEARCH_WAIT_MS - 1));
    expect(replies).toHaveLength(0);
    expect(screen.getByRole("status")).toHaveTextContent("Searching…");
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(replies.map((r) => r.q)).toEqual(["night"]);
    expect(screen.getByRole("heading", { level: 1, name: "Is it here?" })).toBeInTheDocument();
    type("");
    expect(window.location.search).toBe("");
    expect(screen.queryByRole("region", { name: "Search results" })).toBeNull();
  });

  it("gives each title one answer", async () => {
    await searched();
    expect(screen.getByRole("status")).toHaveTextContent("5 titles found");
    expect(row("Here").getByText("In the library in 4K")).toBeInTheDocument();
    expect(row("Here").getByRole("link", { name: "Watch Here" })).toHaveAttribute("href", "https://app.plex.tv/x");
    expect(row("Some").getByText("6 of 10 episodes")).toBeInTheDocument();
    expect(row("Some").queryByRole("button")).toBeNull();
    expect(row("Coming").getByText("On its way, 64%")).toBeInTheDocument();
    expect(row("Waiting").getByText("Waiting for an OK")).toBeInTheDocument();
    expect(row("Missing").getByRole("button", { name: "Request Missing" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Request / })).toHaveLength(1);
  });

  it("watches on a Jellyfin the person has, inside the portal", async () => {
    data.services = [{ id: "jellyfin", active: true, embeddable: true, scheme: "https", host: "j.test" }];
    await searched();
    fireEvent.click(row("Some").getByRole("button", { name: "Watch Some" }));
    expect(nav.push).toHaveBeenCalledWith("/s/jellyfin?at=%2Fweb%2F%23%2Fdetails%3Fid%3Dj1");
  });

  it("asks for a title and shows its new answer", async () => {
    await searched();
    fireEvent.click(screen.getByRole("button", { name: "Request Missing" }));
    await act(async () => fireEvent.click(screen.getByText("send")));
    expect(row("Missing").getByText("Waiting for an OK")).toBeInTheDocument();
  });

  it("has no Request button without `requests` write, and searches with `library` read alone", async () => {
    viewer.levels = { ...NO_LEVELS, library: "read" };
    await searched();
    expect(screen.queryByRole("button", { name: /^Request / })).toBeNull();
    expect(row("Missing").getByText("Not here yet")).toBeInTheDocument();
  });

  it("says it is searching while older titles are still shown", async () => {
    await searched();
    type("other");
    expect(screen.getByRole("status")).toHaveTextContent("Searching…");
    expect(screen.getByRole("heading", { name: "Missing" })).toBeInTheDocument();
  });

  it("never lets an older answer replace a newer one", async () => {
    render(<Discover />);
    type("old");
    await wait();
    type("new");
    await wait();
    await reply(1, [title("2", "Newer")]);
    await reply(0, [title("1", "Older")]);
    expect(screen.getByRole("heading", { name: "Newer" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Older" })).toBeNull();
  });

  it("says when nothing was found", async () => {
    await searched([]);
    expect(screen.getByRole("status")).toHaveTextContent("Nothing found for “night”.");
    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
  });

  it("says searching doesn't work, not that nothing was found, and tries again at once", async () => {
    render(<Discover />);
    type("night");
    await wait();
    await reply(0, { error: "search_unavailable" }, 503);
    expect(screen.getByRole("status")).toHaveTextContent("Searching doesn’t work right now.");
    expect(screen.queryByText(/Nothing found/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    await reply(1, [title("5", "Missing")]);
    expect(screen.getByRole("heading", { name: "Missing" })).toBeInTheDocument();
  });

  it("treats an unreachable portal the same way", async () => {
    fetchMock.mockImplementationOnce(() => Promise.resolve(new Response("[]")));
    viewer.levels = { ...NO_LEVELS, library: "read" };
    render(<Discover />);
    await act(async () => {});
    fetchMock.mockImplementationOnce(() => Promise.reject(new Error("offline")));
    type("night");
    await wait();
    expect(screen.getByRole("status")).toHaveTextContent("Searching doesn’t work right now.");
  });

  it("restores the results from the URL", async () => {
    window.history.replaceState(null, "", "/?q=night");
    render(<Discover />);
    expect(screen.getByRole("searchbox")).toHaveValue("night");
    await wait();
    await reply(0, RESULTS);
    expect(screen.getByRole("heading", { name: "Missing" })).toBeInTheDocument();
  });

  it("follows the address when it changes under the page", async () => {
    const view = await searched();
    window.history.replaceState(null, "", "/");
    view.rerender(<Discover />);
    await act(async () => {});
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(screen.queryByRole("region", { name: "Search results" })).toBeNull();
  });
});
