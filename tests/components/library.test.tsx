// The library page: what it asks for, what it shows, and what it keeps while a title is open.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, within, cleanup } from "@testing-library/react";
import React from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { SORT_KEY } from "@/components/library/sortMemory";
import { claim } from "@/lib/offline/store";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { LibraryEntry, LibraryPage } from "@/lib/media/libraryTypes";
import type { DownloadItem } from "@/lib/media/downloadTypes";

const state = vi.hoisted(() => ({
  phone: false,
  role: "admin",
  levels: {} as object,
  services: [{ id: "radarr", name: "Radarr", host: "r.example" }] as { id: string; name: string; host?: string }[],
  listeners: new Set<() => void>(),
}));

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = (f: () => void) => {
    state.listeners.add(f);
    return () => state.listeners.delete(f);
  };
  return {
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search, () => window.location.search)),
    useRouter: () => ({ push: vi.fn() }),
    usePathname: () => "/library",
  };
});
vi.mock("next/link", () => ({
  default: ({ href, children, prefetch: _p, scroll: _s, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean; scroll?: boolean }) => (
    <a href={href} {...rest} onClick={(e) => e.preventDefault()}>
      {children}
    </a>
  ),
}));
vi.mock("@/app/(portal)/library/actions", () => ({ bulkUpdate: vi.fn() }));
vi.mock("@/components/portal/DataProvider", () => ({ useRefresh: () => vi.fn() }));
vi.mock("@/components/portal/useShellNav", () => ({ useNavSections: () => [] }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => state.phone }));
vi.mock("@/components/portal/PortalProvider", () => ({
  usePortal: () => ({ levels: state.levels, role: state.role, user: { id: "u1" }, paletteOpen: true, setPaletteOpen: vi.fn() }),
}));
vi.mock("@/components/hooks/useVisibleServices", () => ({ useVisibleServices: () => state.services }));

import { LOADING_DELAY_MS } from "@/components/Skeleton";
import { Library, SEARCH_DELAY_MS } from "@/components/views/Library";
import { libraryHref, resetLibraryMemory } from "@/components/library/memory";
import { CommandPalette } from "@/components/portal/CommandPalette";
import { PALETTE_DELAY_MS } from "@/components/library/usePaletteTitles";
import { libraryState, downloadState, downloadsByTitle } from "@/components/library/text";
import { readState, pageHref } from "@/components/library/libraryUrl";

const movie = (n: number, over: Partial<LibraryEntry> = {}): LibraryEntry => ({
  kind: "movie",
  serviceId: "radarr",
  tmdbId: n,
  title: `Movie ${n}`,
  sortTitle: `movie ${n}`,
  year: 2024,
  poster: `/api/artwork?p=${n}`,
  state: "complete",
  resolution: "2160p",
  ...over,
});

const page = (items: LibraryEntry[], over: Partial<LibraryPage> = {}): LibraryPage => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 50,
  counts: { movie: { all: 1200, missing: 30, cutoff: 100 }, series: { all: 84, missing: 7, cutoff: 12 } },
  genres: [],
  sources: [
    { id: "radarr", kind: "movie", name: "Radarr", ok: true },
    { id: "sonarr", kind: "series", name: "Sonarr", ok: true },
  ],
  ...over,
});

let answer: (url: URL) => LibraryPage | null;
let queue: DownloadItem[];
const reply = (url: string) => {
  // The chip's number, which these tests are not about (tests/components/collections.test.tsx).
  if (url.startsWith("/api/library/collections")) return { ok: true, json: async () => ({ configured: false, total: 0, items: [] }) };
  if (url === "/api/downloads") return { ok: true, json: async () => ({ items: queue, sources: [], importedToday: 0 }) };
  const body = answer(new URL(url, "http://x"));
  return { ok: body !== null, json: async () => body };
};
const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => reply(url));
const asked = () => fetchMock.mock.calls.map((c) => c[0]).filter((u) => u.startsWith("/api/library?"));
const lastAsked = () => new URL(asked().at(-1)!, "http://x").searchParams;
const tick = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const draw = async () => {
  const view = render(<Library />);
  await tick();
  return view;
};
const tiles = () => screen.queryAllByRole("link").filter((a) => a.classList.contains("aerie-lib-tile"));
const chip = (name: string) => screen.getByRole("button", { name });
const searchbox = () => screen.getByRole("searchbox");
const type = (value: string) => fireEvent.change(searchbox(), { target: { value } });

const replaceState = window.history.replaceState.bind(window.history);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockClear();
  fetchMock.mockImplementation(async (url: string) => reply(url));
  resetLibraryMemory();
  localStorage.clear();
  replaceState(null, "", "/library");
  vi.spyOn(window.history, "replaceState").mockImplementation((...args) => {
    replaceState(...args);
    state.listeners.forEach((f) => f());
  });
  state.phone = false;
  state.role = "admin";
  state.levels = ADMIN_LEVELS;
  state.services = [{ id: "radarr", name: "Radarr", host: "r.example" }];
  answer = () => page([movie(1), movie(2)]);
  queue = [];
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("chips, order and search", () => {
  it("asks for the recently added first and says how many titles there are", async () => {
    await draw();
    expect(lastAsked().get("sort")).toBe("added");
    expect(lastAsked().get("page")).toBe("1");
    expect(searchbox()).toHaveAttribute("placeholder", "Search 1,284 titles");
    expect(tiles()).toHaveLength(2);
    expect(tiles()[0]).toHaveAttribute("href", "/library/movie/1");
  });

  it("puts a chip and the order into the request and the address", async () => {
    await draw();
    fireEvent.click(chip("Movies 1,200"));
    await tick();
    expect(lastAsked().get("kind")).toBe("movie");
    expect(window.location.search).toBe("?kind=movie");
    expect(chip("Movies 1,200")).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(chip("Missing 37"));
    await tick();
    expect(lastAsked().get("filter")).toBe("missing");
    expect(lastAsked().get("kind")).toBeNull();

    fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), { target: { value: "size" } });
    await tick();
    expect(lastAsked().get("sort")).toBe("size");
    expect(window.location.search).toBe("?filter=missing&sort=size");
    fireEvent.click(chip("Below cutoff 112"));
    await tick();
    expect(lastAsked().get("filter")).toBe("cutoff");
  });

  it("restores search, chip and order from the address", async () => {
    replaceState(null, "", "/library?kind=series&q=tide&sort=title");
    await draw();
    expect(searchbox()).toHaveValue("tide");
    expect(chip("Series 84")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("combobox", { name: "Sort by" })).toHaveValue("title");
    expect(Object.fromEntries(lastAsked())).toMatchObject({ kind: "series", q: "tide", sort: "title" });
  });

  it("follows the address when it changes by itself", async () => {
    await draw();
    act(() => window.history.replaceState(null, "", "/library?q=salt"));
    await tick();
    expect(searchbox()).toHaveValue("salt");
    expect(lastAsked().get("q")).toBe("salt");
  });

  it("waits for typing to rest before asking", async () => {
    await draw();
    const before = asked().length;
    type("sa");
    await tick(SEARCH_DELAY_MS - 50);
    type("salt");
    await tick(SEARCH_DELAY_MS - 1);
    expect(asked()).toHaveLength(before);
    await tick(1);
    expect(asked()).toHaveLength(before + 1);
    expect(lastAsked().get("q")).toBe("salt");
    expect(window.location.search).toBe("?q=salt");
  });

  it("searches at once on Search", async () => {
    await draw();
    type("salt");
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await tick();
    expect(lastAsked().get("q")).toBe("salt");
  });

  it("drops the answer to an earlier search that comes late", async () => {
    await draw();
    let release!: () => void;
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes("q=old")) {
        signal = init?.signal ?? undefined;
        await new Promise<void>((done) => (release = done));
      }
      return reply(url);
    });
    answer = (url) => page([movie(url.searchParams.get("q") === "old" ? 7 : 8)]);
    type("old");
    await tick(SEARCH_DELAY_MS);
    type("new");
    await tick(SEARCH_DELAY_MS);
    expect(signal?.aborted).toBe(true);
    await act(async () => release());
    await tick();
    expect(screen.getByText("Movie 8")).toBeInTheDocument();
    expect(screen.queryByText("Movie 7")).not.toBeInTheDocument();
  });
});

describe("the remembered order", () => {
  const order = () => screen.getByRole("combobox", { name: "Sort by" });
  const choose = async (value: string) => {
    fireEvent.change(order(), { target: { value } });
    await tick();
  };
  const sorts = () => asked().map((u) => new URL(u, "http://x").searchParams.get("sort"));
  /** Opened from the menu: the address says nothing. */
  const reopen = async (address = "/library") => {
    cleanup();
    resetLibraryMemory();
    replaceState(null, "", address);
    fetchMock.mockClear();
    return draw();
  };

  it("opens in the chosen order, asks for it alone and names it in the address", async () => {
    await draw();
    await choose("title");
    await reopen();
    expect(order()).toHaveValue("title");
    expect(sorts()).toEqual(["title"]);
    expect(window.location.search).toBe("?sort=title");
    fireEvent.click(tiles()[0]);
    expect(libraryHref()).toBe("/library?sort=title");
  });

  it("is forgotten when another person signs in", async () => {
    claim("u1");
    await draw();
    await choose("year");
    expect(localStorage.getItem("aerie.librarySort")).toBe("year");
    claim("u2");
    await reopen();
    expect(order()).toHaveValue("added");
  });

  it("lets an order in the address win, without remembering it", async () => {
    localStorage.setItem(SORT_KEY, "title");
    await reopen("/library?sort=year");
    expect(sorts()).toEqual(["year"]);
    fireEvent.click(chip("Movies 1,200"));
    await tick();
    expect(window.location.search).toBe("?kind=movie&sort=year");
    await reopen();
    expect(order()).toHaveValue("title");
  });

  it("keeps the default order from a link, through a chip", async () => {
    localStorage.setItem(SORT_KEY, "title");
    await reopen("/library?sort=added");
    fireEvent.click(chip("Movies 1,200"));
    await tick();
    expect(order()).toHaveValue("added");
    expect(window.location.search).toBe("?kind=movie&sort=added");
  });

  it("remembers the default once it is chosen again", async () => {
    await draw();
    await choose("title");
    await choose("added");
    expect(window.location.search).toBe("");
    await reopen();
    expect(order()).toHaveValue("added");
  });

  it("gives the default order to someone who may not sort by size", async () => {
    localStorage.setItem(SORT_KEY, "size");
    state.levels = { ...NO_LEVELS, library: "read" };
    await draw();
    expect(order()).toHaveValue("added");
    expect(sorts()).toEqual(["added"]);
    expect(window.location.search).toBe("");
    fireEvent.click(chip("Movies 1,200"));
    await tick();
    expect(window.location.search).toBe("?kind=movie");
  });

  it("works as before without storage", async () => {
    const refuse = () => {
      throw new Error("blocked");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(refuse);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(refuse);
    await draw();
    expect(sorts()).toEqual(["added"]);
    await choose("title");
    expect(window.location.search).toBe("?sort=title");
    expect(sorts().at(-1)).toBe("title");
    await choose("added");
    expect(window.location.search).toBe("");
  });

  it("asks nothing for the wrong order while a server-rendered page hydrates", async () => {
    localStorage.setItem(SORT_KEY, "title");
    const container = document.body.appendChild(document.createElement("div"));
    container.innerHTML = renderToString(<Library />);
    expect(fetchMock).not.toHaveBeenCalled();
    const errors = vi.fn();
    const root = await act(async () => hydrateRoot(container, <Library />, { onRecoverableError: errors }));
    await tick();
    expect(errors).not.toHaveBeenCalled();
    expect(sorts()).toEqual(["title"]);
    act(() => root.unmount());
    container.remove();
  });
});

describe("loading more", () => {
  const pages = (url: URL) => {
    const n = Number(url.searchParams.get("page"));
    return page(n === 1 ? [movie(1)] : [movie(1), movie(2)], { total: 2, page: n });
  };

  it("adds the next page after the loaded titles, without repeating one", async () => {
    answer = pages;
    await draw();
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    await tick();
    expect(lastAsked().get("page")).toBe("2");
    expect(tiles()).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("loads it by itself when the end comes into view", async () => {
    let seen!: (entries: { isIntersecting: boolean }[]) => void;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: typeof seen) {
          seen = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    answer = pages;
    await draw();
    await act(async () => seen([{ isIntersecting: true }]));
    await tick();
    expect(tiles()).toHaveLength(2);
  });

  it("says when the next page can't be read, and leaves the button", async () => {
    answer = (url) => (url.searchParams.get("page") === "1" ? page([movie(1)], { total: 2 }) : null);
    await draw();
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    await tick();
    expect(screen.getByRole("alert")).toHaveTextContent("couldn’t be read");
    expect(screen.getByRole("button", { name: "Load more" })).toBeInTheDocument();
    expect(tiles()).toHaveLength(1);
  });
});

describe("coming back from a title", () => {
  it("shows the same pages at the same place, and reads them afresh", async () => {
    replaceState(null, "", "/library?kind=movie");
    answer = (url) => {
      const n = Number(url.searchParams.get("page"));
      return page([movie(n)], { total: 2, page: n });
    };
    const first = await draw();
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    await tick();
    const root = first.container.querySelector<HTMLElement>(".aerie-lib")!;
    root.scrollTop = 640;
    fireEvent.click(tiles()[1]);
    expect(libraryHref()).toBe("/library?kind=movie");
    first.unmount();

    fetchMock.mockClear();
    const again = render(<Library />);
    // Before anything was answered.
    expect(tiles()).toHaveLength(2);
    expect(again.container.querySelector<HTMLElement>(".aerie-lib")!.scrollTop).toBe(640);
    await tick();
    expect(asked().map((u) => new URL(u, "http://x").searchParams.get("page"))).toEqual(["1", "2"]);
    expect(tiles()).toHaveLength(2);
  });

  it("keeps the list it came back to when reading it again fails", async () => {
    const first = await draw();
    fireEvent.click(tiles()[0]);
    first.unmount();
    answer = () => null;
    await draw();
    expect(tiles()).toHaveLength(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("starts at the top for another list", async () => {
    const first = await draw();
    fireEvent.click(tiles()[0]);
    first.unmount();
    replaceState(null, "", "/library?kind=series");
    const again = render(<Library />);
    expect(tiles()).toHaveLength(0);
    expect(again.container.querySelector<HTMLElement>(".aerie-lib")!.scrollTop).toBe(0);
  });
});

describe("what a tile says", () => {
  const item = (over: Partial<DownloadItem>): DownloadItem =>
    ({ key: "k", serviceId: "radarr", queueIds: [1], title: "x", release: "x", pct: 64, sizeBytes: 100, leftBytes: 36, state: "downloading", ...over });

  it("words the state of a title", () => {
    expect(libraryState(movie(1), false).text).toBe("4K");
    expect(libraryState(movie(1, { resolution: undefined }), false).text).toBe("Complete");
    const some = movie(1, { kind: "series", state: "partial", episodes: { have: 18, wanted: 20 } });
    expect(libraryState(some, true).text).toBe("18 of 20");
    expect(libraryState(some, false).text).toBe("18 of 20 episodes");
    expect(libraryState(movie(1, { kind: "series", state: "unreleased" }), false).text).toBe("Not aired");
    expect(libraryState(movie(1, { state: "unreleased" }), false).text).toBe("Not out yet");
    expect(libraryState(movie(1, { state: "missing" }), false).text).toBe("Missing");
    expect(libraryState(movie(1, { state: "unmonitored" }), false).text).toBe("Not monitored");
  });

  it("words a download", () => {
    expect(downloadState([item({})], true)?.text).toBe("64%");
    expect(downloadState([item({ pct: 0 }), item({ pct: 100, sizeBytes: 300 })], false)?.text).toBe("Downloading, 75%");
    expect(downloadState([item({}), item({ state: "attention" })], true)?.text).toBe("Stuck");
    expect(downloadState([item({ state: "paused" })], true)?.text).toBe("Paused");
    expect(downloadState([item({ state: "queued" })], true)?.text).toBe("Queued");
    expect(downloadState([], true)).toBeUndefined();
  });

  it("matches a download by id and kind, never by name", () => {
    const found = downloadsByTitle([item({ tmdbId: 1 }), item({ serviceId: "s5", tvdbId: 1 }), item({ title: "Movie 2" })]);
    expect([...found.keys()]).toEqual(["movie:1", "series:1"]);
  });

  it("shows progress from the queue to people with downloads read", async () => {
    queue = [item({ tmdbId: 1 })];
    await draw();
    expect(tiles()[0]).toHaveTextContent("Downloading, 64%");
    expect(tiles()[1]).toHaveTextContent("4K");
  });

  it("drops the progress once downloads read is gone", async () => {
    queue = [item({ tmdbId: 1 })];
    const view = await draw();
    expect(tiles()[0]).toHaveTextContent("Downloading, 64%");
    state.levels = { ...ADMIN_LEVELS, downloads: "none" };
    view.rerender(<Library />);
    await tick();
    expect(tiles()[0]).not.toHaveTextContent("Downloading");
  });

  it("keeps the poster's room and name when there is no picture", async () => {
    answer = () => page([movie(1, { poster: undefined })]);
    const view = await draw();
    expect(view.container.querySelector("img")).toBeNull();
    expect(view.container.querySelector<HTMLElement>(".aerie-lib-poster > div")!.style.aspectRatio).toBe("1 / 1.5");
    expect(tiles()[0]).toHaveTextContent("Movie 1");
  });
});

describe("read and write", () => {
  const names = () => within(screen.getByRole("group", { name: "Show" })).getAllByRole("button").map((b) => b.textContent);
  const levelsOf = (library: "read" | "write") => {
    state.role = "user";
    state.levels = { ...NO_LEVELS, library } satisfies SectionLevels;
  };
  const plain = ["Everything", "Movies", "Series"];

  it.each([
    ["read", ["Everything 1,284", "Movies 1,200", "Series 84"]],
    ["write", ["Everything 1,284", "Movies 1,200", "Series 84", "Missing 37", "Below cutoff 112"]],
  ] as const)("numbers the chips with library %s", async (library, expected) => {
    levelsOf(library);
    await draw();
    expect(names()).toEqual(expected);
  });

  it.each([
    ["read", plain],
    ["write", [...plain, "Missing", "Below cutoff"]],
  ] as const)("has no numbers before the counts are there, with library %s", async (library, expected) => {
    levelsOf(library);
    fetchMock.mockImplementation(() => new Promise(() => {}));
    await draw();
    expect(names()).toEqual(expected);
  });

  it.each([
    ["read", ["Everything", "Movies 1,200", "Series"]],
    ["write", ["Everything", "Movies 1,200", "Series", "Missing", "Below cutoff"]],
  ] as const)("leaves out the numbers of a source that can't be read, with library %s", async (library, expected) => {
    levelsOf(library);
    answer = () =>
      page([movie(1)], {
        sources: [
          { id: "radarr", kind: "movie", name: "Radarr", ok: true },
          { id: "sonarr", kind: "series", name: "Sonarr", ok: false },
        ],
      });
    await draw();
    expect(names()).toEqual(expected);
    expect(searchbox()).toHaveAttribute("placeholder", "Search the library");
  });

  it("shows zero as 0", async () => {
    answer = () => page([], { counts: { movie: { all: 0, missing: 0, cutoff: 0 }, series: { all: 0, missing: 0, cutoff: 0 } } });
    await draw();
    expect(names()).toEqual(["Everything 0", "Movies 0", "Series 0", "Missing 0", "Below cutoff 0"]);
  });

  it("offers a reader neither the write chips, the size order nor the queue", async () => {
    state.role = "user";
    state.levels = { ...NO_LEVELS, library: "read" } satisfies SectionLevels;
    replaceState(null, "", "/library?filter=cutoff&sort=size");
    await draw();
    expect(screen.queryByRole("button", { name: /Missing|Below cutoff/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Largest first" })).not.toBeInTheDocument();
    expect(lastAsked().get("filter")).toBeNull();
    expect(lastAsked().get("sort")).toBe("added");
    expect(fetchMock.mock.calls.map((c) => c[0])).not.toContain("/api/downloads");
  });

  it("links to Free up space only with write", async () => {
    state.role = "user";
    state.levels = { ...NO_LEVELS, library: "read" } satisfies SectionLevels;
    await draw();
    expect(screen.queryByRole("link", { name: "Free up space" })).not.toBeInTheDocument();
    cleanup();
    state.levels = { ...NO_LEVELS, library: "write" } satisfies SectionLevels;
    await draw();
    expect(screen.getByRole("link", { name: "Free up space" })).toHaveAttribute("href", "/library/space");
  });

  it("links to the numbers for everyone who reads the library", async () => {
    state.role = "user";
    state.levels = { ...NO_LEVELS, library: "read" } satisfies SectionLevels;
    await draw();
    expect(screen.getByRole("link", { name: "In numbers" })).toHaveAttribute("href", "/library/numbers");
  });

  it("leaves what is as usual out of the address", () => {
    expect(pageHref(readState(new URLSearchParams("sort=added&kind=nope&q=+"), true))).toBe("/library");
  });
});

describe("when there is nothing to show", () => {
  const none = { items: [], total: 0 };

  it("says it is loading, with room for the posters, once it takes a moment", async () => {
    fetchMock.mockImplementation(() => new Promise(() => {}));
    const view = render(<Library />);
    expect(view.container.querySelector(".aerie-skeleton")).toBeNull();
    await tick(LOADING_DELAY_MS);
    expect(screen.getByRole("status")).toHaveTextContent("Loading the library…");
    expect(view.container.querySelectorAll(".aerie-lib-room > .aerie-skeleton")).toHaveLength(12);
  });

  it("offers to clear the filters and to search everywhere", async () => {
    replaceState(null, "", "/library?kind=movie&q=zzz");
    answer = (url) => (url.searchParams.get("q") ? page([], none) : page([movie(1)]));
    await draw();
    expect(screen.getByRole("link", { name: "Search everywhere" })).toHaveAttribute("href", "/?q=zzz");
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    await tick();
    expect(window.location.search).toBe("");
    expect(searchbox()).toHaveValue("");
    expect(tiles()).toHaveLength(1);
  });

  it("offers no search on Discover without requests write", async () => {
    state.levels = { ...NO_LEVELS, library: "read" };
    replaceState(null, "", "/library?q=zzz");
    answer = () => page([], none);
    await draw();
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Search everywhere" })).not.toBeInTheDocument();
  });

  it("says when the library is empty", async () => {
    answer = () => page([], none);
    await draw();
    expect(screen.getByText("Nothing in the library yet.")).toBeInTheDocument();
  });

  it("points an admin to Settings when nothing is set up, and others nowhere", async () => {
    answer = () => page([], { ...none, sources: [] });
    const admin = await draw();
    expect(screen.getByRole("link", { name: "Open Settings" })).toHaveAttribute("href", "/admin");
    admin.unmount();
    state.role = "user";
    await draw();
    expect(screen.getByText("There is nothing to show here yet.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open Settings" })).not.toBeInTheDocument();
  });

  it("names the service that doesn't answer, and keeps the other's titles", async () => {
    state.services = [{ id: "sonarr", name: "Sonarr" }];
    answer = () =>
      page([movie(1)], {
        sources: [
          { id: "s6", kind: "movie", name: "Movies", ok: false },
          { id: "sonarr", kind: "series", name: "Sonarr", ok: false },
        ],
      });
    await draw();
    expect(screen.getByText("Sonarr isn’t responding,")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Sonarr" })).toHaveAttribute("href", "/s/sonarr");
    expect(screen.getByText("The movies can’t all be read right now.")).toBeInTheDocument();
    expect(tiles()).toHaveLength(1);
  });

  it("says when the library can't be read, and tries again", async () => {
    answer = () => null;
    await draw();
    expect(screen.getByRole("alert")).toHaveTextContent("can’t be read");
    answer = () => page([movie(1)]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await tick();
    expect(tiles()).toHaveLength(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("on a phone leaves out the Search button and the second line", async () => {
    state.phone = true;
    await draw();
    expect(screen.queryByRole("button", { name: "Search" })).not.toBeInTheDocument();
    expect(within(tiles()[0]).queryByText("Movie, 2024")).not.toBeInTheDocument();
  });
});

describe("the search menu", () => {
  const box = () => screen.getByRole("combobox");

  it("offers matching titles from the library route", async () => {
    answer = () => page([movie(1), movie(2, { kind: "series", tmdbId: undefined, tvdbId: 72, year: undefined })]);
    render(<CommandPalette />);
    fireEvent.change(box(), { target: { value: "movie" } });
    await tick(PALETTE_DELAY_MS);
    expect(lastAsked().get("q")).toBe("movie");
    expect(lastAsked().get("pageSize")).toBe("5");
    const group = screen.getByRole("group", { name: "Titles" });
    expect(within(group).getAllByRole("option")).toHaveLength(2);
    // Nothing of an earlier search stays for words too short to search.
    fireEvent.change(box(), { target: { value: "o" } });
    expect(screen.queryByRole("group", { name: "Titles" })).not.toBeInTheDocument();
  });

  it("asks nothing without library read", async () => {
    state.levels = NO_LEVELS;
    render(<CommandPalette />);
    fireEvent.change(box(), { target: { value: "movie" } });
    await tick(PALETTE_DELAY_MS);
    expect(asked()).toHaveLength(0);
  });
});
