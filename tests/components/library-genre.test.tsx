// The library's genre: the select, the phone's line, the address and coming back.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS } from "@/lib/auth/sections";
import type { LibraryPage } from "@/lib/media/libraryTypes";

const state = vi.hoisted(() => ({ phone: false, listeners: new Set<() => void>() }));

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = (f: () => void) => {
    state.listeners.add(f);
    return () => state.listeners.delete(f);
  };
  return { useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search, () => window.location.search)) };
});
vi.mock("next/link", () => ({
  default: ({ href, children, prefetch: _p, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean }) => (
    <a href={href} {...rest} onClick={(e) => e.preventDefault()}>
      {children}
    </a>
  ),
}));
vi.mock("@/app/(portal)/library/actions", () => ({ bulkUpdate: vi.fn() }));
vi.mock("@/components/portal/DataProvider", () => ({ useRefresh: () => vi.fn() }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => state.phone }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: ADMIN_LEVELS, role: "admin", user: { id: "u1" } }) }));
vi.mock("@/components/hooks/useVisibleServices", () => ({ useVisibleServices: () => [] }));

import { Library } from "@/components/views/Library";
import { libraryHref, resetLibraryMemory } from "@/components/library/memory";
import { apiUrl, pageHref, readState } from "@/components/library/libraryUrl";

const page = (over: Partial<LibraryPage> = {}): LibraryPage => ({
  items: [{ kind: "movie", serviceId: "radarr", tmdbId: 1, title: "Alpha", sortTitle: "alpha", state: "complete" }],
  total: 1,
  page: 1,
  pageSize: 50,
  counts: { movie: { all: 1, missing: 0, cutoff: 0 }, series: { all: 0, missing: 0, cutoff: 0 } },
  genres: [{ key: "drama", name: "Drama", count: 1 }],
  sources: [{ id: "radarr", kind: "movie", name: "Radarr", ok: true }],
  ...over,
});

let answer = page();
const fetchMock = vi.fn(async (_url: string) => Response.json(answer));
const replace = window.history.replaceState.bind(window.history);

beforeEach(() => {
  answer = page();
  state.phone = false;
  resetLibraryMemory();
  localStorage.clear();
  replace(null, "", "/library");
  vi.spyOn(window.history, "replaceState").mockImplementation((data, unused, url) => {
    replace(data, unused, url);
    React.act(() => state.listeners.forEach((f) => f()));
  });
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const select = () => screen.getByRole("combobox", { name: "Genre" }) as HTMLSelectElement;
const asked = () => fetchMock.mock.calls.map((c) => c[0]).filter((u) => u.startsWith("/api/library?")).at(-1)!;

describe("the genre in the address", () => {
  it("is read, written and asked for", () => {
    const read = readState(new URLSearchParams("genre=Drama&q=a&kind=movie"), true);
    expect(read.genre).toBe("drama");
    expect(pageHref(read)).toBe("/library?kind=movie&q=a&genre=drama");
    expect(apiUrl(read, 1)).toContain("genre=drama");
    expect(pageHref({ ...read, genre: "" })).not.toContain("genre");
  });
});

describe("the genre select", () => {
  it("lists the genres with their numbers and narrows the list", async () => {
    render(<Library />);
    await screen.findByRole("option", { name: "Drama (1)" });
    expect(select().value).toBe("");
    fireEvent.change(select(), { target: { value: "drama" } });
    expect(window.location.search).toBe("?genre=drama");
    await vi.waitFor(() => expect(asked()).toContain("genre=drama"));
    expect(select().closest("[data-chosen]")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Clear genre" })).toBeNull();
  });

  it("on a phone has its own line with the number and a cross", async () => {
    state.phone = true;
    replace(null, "", "/library?genre=drama");
    render(<Library />);
    await screen.findByText("1 title");
    fireEvent.click(screen.getByRole("button", { name: "Clear genre" }));
    expect(window.location.search).toBe("");
    expect(select().value).toBe("");
  });

  it("names a genre nothing has, and offers to show all genres", async () => {
    replace(null, "", "/library?genre=film-noir&kind=movie");
    answer = page({ items: [], total: 0 });
    render(<Library />);
    fireEvent.click(await screen.findByRole("button", { name: "Show all genres" }));
    expect(window.location.search).toBe("?kind=movie");
  });

  it("is kept for the way back from a title", async () => {
    replace(null, "", "/library?genre=drama");
    const first = render(<Library />);
    await screen.findByRole("link", { name: /Alpha/ });
    fireEvent.click(screen.getByRole("link", { name: /Alpha/ }));
    expect(libraryHref()).toBe("/library?genre=drama");
    first.unmount();
    render(<Library />);
    // The loaded list is there at once.
    expect(screen.getByRole("link", { name: /Alpha/ })).toBeTruthy();
    expect(select().value).toBe("drama");
  });
});
