// Film series in the library: the chip, the tiles, a series' page and asking for a missing movie.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { CollectionDetail, CollectionList } from "@/lib/media/collectionTypes";
import type { LibraryPage } from "@/lib/media/libraryTypes";

const state = vi.hoisted(() => ({ phone: false, role: "admin", realRole: undefined as string | undefined, levels: {} as object, listeners: new Set<() => void>() }));

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = (f: () => void) => {
    state.listeners.add(f);
    return () => state.listeners.delete(f);
  };
  return { useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search, () => window.location.search)) };
});
vi.mock("next/link", () => ({
  default: ({ href, children, prefetch: _p, scroll: _s, onClick, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean; scroll?: boolean }) => (
    <a href={href} {...rest} onClick={(e) => { onClick?.(e); e.preventDefault(); }}>
      {children}
    </a>
  ),
}));
vi.mock("@/app/(portal)/library/actions", () => ({ bulkUpdate: vi.fn() }));
vi.mock("@/components/portal/DataProvider", () => ({ useRefresh: () => vi.fn() }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => state.phone }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: state.levels, role: state.role, realRole: state.realRole, user: { id: "u1" } }) }));
vi.mock("@/components/hooks/useVisibleServices", () => ({ useVisibleServices: () => [] }));
vi.mock("@/components/requests/RequestDialog", () => ({
  RequestDialog: ({ target, onSent, onClose }: { target: { tmdbId: number; title: string }; onSent: (r: unknown) => void; onClose: () => void }) => (
    <div role="dialog" aria-label={`${target.title} ${target.tmdbId}`}>
      <button type="button" onClick={() => onSent({ ok: true, autoApproved: false })}>Send</button>
      <button type="button" onClick={() => onSent({ ok: false })}>Refused</button>
      <button type="button" onClick={onClose}>Close</button>
    </div>
  ),
}));

import { Library } from "@/components/views/Library";
import { Collection } from "@/components/views/Collection";
import { libraryHref, resetLibraryMemory } from "@/components/library/memory";
import { apiUrl, pageHref, readState } from "@/components/library/libraryUrl";

const library: LibraryPage = {
  items: [{ kind: "movie", serviceId: "radarr", tmdbId: 1, title: "Alpha", sortTitle: "alpha", state: "complete" }],
  total: 1,
  page: 1,
  pageSize: 50,
  counts: { movie: { all: 1, missing: 0, cutoff: 0 }, series: { all: 0, missing: 0, cutoff: 0 } },
  genres: [],
  sources: [{ id: "radarr", kind: "movie", name: "Radarr", ok: true }],
};
let list: CollectionList | null;
let detail: CollectionDetail | number;
const fetchMock = vi.fn(async (url: string) => {
  if (url.startsWith("/api/library/collections/")) return typeof detail === "number" ? new Response(null, { status: detail }) : Response.json(detail);
  if (url.startsWith("/api/library/collections")) return list ? Response.json(list) : new Response(null, { status: 503 });
  return Response.json(library);
});
const replace = window.history.replaceState.bind(window.history);

beforeEach(() => {
  list = {
    configured: true,
    total: 2,
    items: [
      { id: 600, name: "Gappy", total: 3, here: 2, posters: [{ art: "/a", here: true }, { art: "/b", here: true }, { here: false }] },
      { id: 500, name: "Whole", total: 2, here: 2, posters: [{ art: "/c", here: true }, { art: "/d", here: true }] },
    ],
  };
  detail = {
    id: 600,
    name: "Gappy",
    overview: "Three of them.",
    total: 3,
    here: 1,
    movies: [
      { tmdbId: 21, title: "Delta", year: 2010, here: true, resolution: "2160p" },
      { tmdbId: 22, title: "Eps", year: 2015, here: false, state: "pending" },
      { tmdbId: 23, title: "Zeta", year: 2020, here: false, state: null },
    ],
  };
  state.phone = false;
  state.role = "admin";
  state.realRole = undefined;
  state.levels = ADMIN_LEVELS;
  resetLibraryMemory();
  localStorage.clear();
  replace(null, "", "/library");
  vi.spyOn(window.history, "replaceState").mockImplementation((data, unused, url) => {
    replace(data, unused, url);
    act(() => state.listeners.forEach((f) => f()));
  });
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const levels = (over: Partial<SectionLevels>) => {
  state.role = "user";
  state.levels = { ...NO_LEVELS, ...over };
};
const chip = () => screen.findByRole("button", { name: "Collections 2" });
const open = async () => {
  replace(null, "", "/library?view=collections");
  render(<Library />);
  await screen.findByRole("list", { name: "Collections" });
};

describe("the address", () => {
  it("holds the view, and leaves the titles behind it unnarrowed", () => {
    const read = readState(new URLSearchParams("view=collections&q=gap"), true);
    expect(read.view).toBe("collections");
    expect(pageHref(read)).toBe("/library?view=collections&q=gap");
    expect(apiUrl(read, 1)).not.toMatch(/view=|q=/);
    // No genre narrows the chips' numbers while its control is hidden; the address keeps it for the way back.
    const narrowed = readState(new URLSearchParams("view=collections&genre=drama"), true);
    expect(pageHref(narrowed)).toBe("/library?view=collections&genre=drama");
    expect(apiUrl(narrowed, 1)).not.toContain("genre");
  });
});

describe("the library", () => {
  it("has the chip last, and shows the collections when it is chosen", async () => {
    render(<Library />);
    const last = await chip();
    expect(within(screen.getByRole("group", { name: "Show" })).getAllByRole("button").at(-1)).toBe(last);
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    fireEvent.click(last);
    expect(window.location.search).toBe("?view=collections");
    expect(await screen.findByRole("link", { name: /Gappy.*2 of 3 here/ })).toHaveAttribute("href", "/library/collection/600");
    expect(screen.getByRole("link", { name: /Whole.*All 2 here/ })).toBeInTheDocument();
    for (const name of ["Genre", "Sort by"]) expect(screen.queryByRole("combobox", { name })).toBeNull();
    expect(screen.queryByRole("button", { name: /^(Select|Done)$/ })).toBeNull();
    expect(screen.queryByText("Alpha")).toBeNull();
    expect(screen.getByRole("searchbox")).toHaveAttribute("placeholder", "Search 2 collections");
  });

  it("shows three posters, the missing one marked", async () => {
    await open();
    const posters = screen.getByRole("link", { name: /Gappy/ }).querySelectorAll(".aerie-coll-poster");
    expect([...posters].map((p) => p.hasAttribute("data-missing"))).toEqual([false, false, true]);
  });

  it("shows a movie's icon for a poster that can't be loaded", async () => {
    await open();
    const gappy = screen.getByRole("link", { name: /Gappy/ });
    expect(gappy.querySelectorAll("img")).toHaveLength(2);
    fireEvent.error(gappy.querySelector("img")!);
    expect(gappy.querySelectorAll("img")).toHaveLength(1);
  });

  it("searches the names", async () => {
    await open();
    list = { configured: true, total: 2, items: [] };
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzz" } });
    expect(await screen.findByText("No collection is called “zzz”.")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map((c) => c[0])).toContain("/api/library/collections?q=zzz");
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(window.location.search).toBe("?view=collections");
  });

  it("has no chip without Radarr", async () => {
    list = { configured: false, total: 0, items: [] };
    render(<Library />);
    await screen.findByRole("link", { name: /Alpha/ });
    expect(screen.queryByRole("button", { name: /^Collections/ })).toBeNull();
  });

  it("says so when they can't be read, and tries again", async () => {
    const good = list;
    list = null;
    replace(null, "", "/library?view=collections");
    render(<Library />);
    expect(await screen.findByText("The collections couldn’t be read.")).toBeInTheDocument();
    list = good;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: /Gappy/ })).toBeInTheDocument();
  });

  it("asks for a friend's answer while an admin previews a member", async () => {
    state.role = "user";
    state.realRole = "admin";
    render(<Library />);
    await chip();
    expect(fetchMock.mock.calls.map((c) => c[0])).toContain("/api/library/collections?as=friend");
  });

  it("comes back to the collections that were left, without waiting", async () => {
    await open();
    await screen.findByRole("button", { name: "Collections 2" });
    await vi.waitFor(() => expect(screen.queryByRole("list", { name: "Collections" })).not.toBeNull());
    await act(async () => {});
    fireEvent.click(screen.getByRole("link", { name: /Gappy/ }));
    expect(libraryHref()).toBe("/library?view=collections");
    cleanup();
    fetchMock.mockImplementationOnce(() => new Promise<Response>(() => {}));
    render(<Library />);
    expect(screen.getByRole("link", { name: /Gappy/ })).toBeInTheDocument();
  });
});

describe("a collection's page", () => {
  it("lists the movies with quality, state and a Request button", async () => {
    render(<Collection id={600} />);
    expect(await screen.findByRole("heading", { level: 1, name: "Gappy" })).toBeInTheDocument();
    expect(screen.getByText("1 of 3 here")).toBeInTheDocument();
    expect(screen.getByText("Three of them.")).toBeInTheDocument();
    const [delta, eps, zeta] = within(screen.getByRole("list", { name: "Movies" })).getAllByRole("listitem");
    expect(delta).toHaveTextContent("4K");
    expect(within(delta).getByRole("link", { name: "Delta" })).toHaveAttribute("href", "/library/movie/21");
    expect(eps).toHaveTextContent("On its way");
    expect(within(zeta).getByRole("button", { name: "Request Zeta" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Collections" })).toHaveAttribute("href", "/library?view=collections");
  });

  it("opens the request dialog, and then says it is on its way", async () => {
    render(<Collection id={600} />);
    fireEvent.click(await screen.findByRole("button", { name: "Request Zeta" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Zeta 23" })).getByRole("button", { name: "Send" }));
    expect(screen.queryByRole("button", { name: "Request Zeta" })).toBeNull();
    expect(screen.getAllByText("On its way")).toHaveLength(2);
  });

  it("has no button without requests write", async () => {
    levels({ library: "read", requests: "read" });
    render(<Collection id={600} />);
    await screen.findByRole("heading", { level: 1, name: "Gappy" });
    expect(screen.queryByRole("button", { name: /^Request/ })).toBeNull();
    expect(screen.getByText("On its way")).toBeInTheDocument();
  });

  it("shows missing movies without state or button when Seerr didn't answer", async () => {
    detail = { ...(detail as CollectionDetail), movies: (detail as CollectionDetail).movies.map(({ state: _s, ...m }) => m) };
    render(<Collection id={600} />);
    await screen.findByRole("heading", { level: 1, name: "Gappy" });
    expect(screen.queryByRole("button", { name: /^Request/ })).toBeNull();
    expect(screen.queryByText("On its way")).toBeNull();
  });

  it.each([
    [404, "We can’t find that collection."],
    [503, "This collection can’t be shown right now."],
  ])("says so on a %i", async (status, words) => {
    detail = status;
    render(<Collection id={600} />);
    expect(await screen.findByRole("heading", { name: words })).toBeInTheDocument();
  });

  it("reads it again on Try again", async () => {
    const good = detail;
    detail = 503;
    render(<Collection id={600} />);
    const again = await screen.findByRole("button", { name: /Try again/ });
    detail = good;
    fireEvent.click(again);
    expect(await screen.findByRole("heading", { level: 1, name: "Gappy" })).toBeInTheDocument();
  });

  it("closes the dialog without a change when nothing was sent", async () => {
    render(<Collection id={600} />);
    fireEvent.click(await screen.findByRole("button", { name: "Request Zeta" }));
    fireEvent.click(screen.getByRole("button", { name: "Refused" }));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Request Zeta" })).toBeInTheDocument();
  });
});
