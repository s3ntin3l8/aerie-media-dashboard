// The page "Library in numbers": figures, charts with their tables, the links, and "Space" part by part.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import type { LibraryNumbers as Numbers, NumbersSpace } from "@/lib/media/libraryNumbersTypes";

const state = vi.hoisted(() => ({ levels: {} as object }));

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({
  default: ({ href, children, scroll: _s, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; scroll?: boolean }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => false }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: state.levels, role: "admin", realRole: "admin" }) }));
vi.mock("@/components/hooks/useVisibleServices", () => ({ useVisibleServices: () => [] }));

import { LibraryNumbers } from "@/components/views/LibraryNumbers";
import { withNumbers, type MenuPage } from "@/components/portal/searchMenuItems";

const GiB = 1024 ** 3;
const numbers: Numbers = {
  configured: ["movie", "series"],
  unread: [],
  movies: 1284,
  series: 312,
  episodes: 9870,
  minutes: 391 * 1440,
  genres: [{ key: "drama", name: "Drama", count: 612 }, { key: "sci-fi", name: "Sci-Fi", count: 205 }],
  quality: { bars: [{ label: "4K", count: 486 }, { label: "1080p", count: 671 }], unknown: 2 },
  decades: [{ label: "Older", count: 12 }, { label: "2020s", count: 400 }],
  added: [{ month: "2026-09", count: 1200 }, { month: "2026-10", count: 37 }],
};
const space: NumbersSpace = {
  own: { sizeBytes: 1200 * GiB, titles: 48, quietBytes: 300 * GiB, unread: [] },
  whole: { unread: [], movie: { sizeBytes: 5300 * GiB, averageBytes: 4.2 * GiB }, series: { sizeBytes: 3800 * GiB, averageBytes: 0.4 * GiB } },
  people: { unread: [], people: [{ key: "u3", name: "Ada Lind", you: false, sizeBytes: 2400 * GiB }, { key: "none", name: "Not requested", you: false, sizeBytes: 100 * GiB }] },
};

let first: Numbers | number;
let second: NumbersSpace | number;
const fetchMock = vi.fn(async (url: string) => {
  const body = url.startsWith("/api/library/numbers/space") ? second : first;
  return typeof body === "number" ? new Response(null, { status: body }) : Response.json(body);
});

beforeEach(() => {
  first = numbers;
  second = space;
  state.levels = ADMIN_LEVELS;
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const table = (name: string) => screen.getByRole("table", { name });
const cells = (name: string) => within(table(name)).getAllByRole("row").slice(1).map((r) => r.textContent);

describe("the library in numbers", () => {
  it("shows the four figures and every chart as a table", async () => {
    render(<LibraryNumbers />);
    expect(await screen.findByText("391 days")).toBeTruthy();
    for (const text of ["1,284", "312", "9,870"]) expect(screen.getByText(text)).toBeTruthy();
    expect(cells("Movies by picture quality")).toEqual(["4K486", "1080p671"]);
    expect(cells("Titles by decade of release")).toEqual(["Before 197012", "2020s400"]);
    expect(cells("Titles added in each of the last twelve months")).toEqual(["September 20261,200", "October 202637"]);
    expect(screen.getByText("Titles added each month, 1,237 in all")).toBeTruthy();
    expect(screen.getByText("Movies that are here. 2 of unknown quality aren’t shown.")).toBeTruthy();
  });

  it("links each genre to the library with it", async () => {
    render(<LibraryNumbers />);
    await screen.findByText("391 days");
    const genres = within(table("Titles by genre"));
    expect(genres.getByRole("link", { name: "Drama" }).getAttribute("href")).toBe("/library?genre=drama");
    expect(genres.getByRole("link", { name: "Sci-Fi" }).getAttribute("href")).toBe("/library?genre=sci-fi");
  });

  it("shows the space, with each person linked to the tab “By person”", async () => {
    render(<LibraryNumbers />);
    expect(await screen.findByText("Movies 5.2 TB, series 3.7 TB. A movie takes 4.2 GB on average, an episode 410 MB.")).toBeTruthy();
    expect(screen.getByText("48 titles. Nobody has watched 300 GB of that for 12 months.")).toBeTruthy();
    expect(within(table("Space by person")).getByRole("link", { name: "Ada Lind" }).getAttribute("href")).toBe("/library/space?tab=people&person=u3");
    expect(screen.getByRole("link", { name: "Free up space" }).getAttribute("href")).toBe("/library/space");
  });

  it("shows only the parts it was sent", async () => {
    second = { own: { sizeBytes: 0, titles: 0, unread: [] } };
    render(<LibraryNumbers />);
    expect(await screen.findByText("0 titles.")).toBeTruthy();
    expect(screen.queryByText("By person")).toBeNull();
    expect(screen.queryByRole("link", { name: "Free up space" })).toBeNull();
  });

  it("names what can't be read once, and also when only the people miss it", async () => {
    second = { whole: { unread: ["movie"] }, people: { unread: ["movie", "series"], people: [] } };
    render(<LibraryNumbers />);
    expect(await screen.findByText("Series can’t be read right now, so they aren’t counted.")).toBeTruthy();
    expect(screen.getAllByText("Movies can’t be read right now, so they aren’t counted.")).toHaveLength(1);
  });

  it("has no section when there is no part", async () => {
    state.levels = { ...NO_LEVELS, library: "read" };
    second = {};
    render(<LibraryNumbers />);
    await screen.findByText("391 days");
    expect(screen.queryByRole("heading", { name: "Space" })).toBeNull();
  });

  it("says what can't be read and leaves its figures out", async () => {
    first = { configured: ["movie", "series"], unread: ["series"], movies: 3, genres: [], decades: [], added: [] };
    second = 500;
    render(<LibraryNumbers />);
    expect(await screen.findByText("Series can’t be read right now, so they aren’t counted.")).toBeTruthy();
    expect(screen.queryByText("series")).toBeNull();
    expect(screen.queryByText("to watch it all")).toBeNull();
    expect(await screen.findByText(/Space can’t be read right now/)).toBeTruthy();
  });

  it("asks again after a failure", async () => {
    first = 500;
    render(<LibraryNumbers />);
    const retry = await screen.findByRole("button", { name: /Try again/ });
    first = numbers;
    fireEvent.click(retry);
    expect(await screen.findByText("391 days")).toBeTruthy();
  });

  it("says nothing is set up", async () => {
    first = { configured: [], unread: [], genres: [], decades: [], added: [] };
    render(<LibraryNumbers />);
    expect(await screen.findByText(/Add Radarr or Sonarr/)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Space" })).toBeNull();
  });
});

describe("the search menu", () => {
  const pages = [{ id: "home" }, { id: "library" }, { id: "requests" }] as MenuPage[];
  it("offers the numbers after the Library, for those who may open it", () => {
    expect(withNumbers(pages, true).map((p) => p.id)).toEqual(["home", "library", "library-numbers", "requests"]);
    expect(withNumbers(pages, false)).toEqual(pages);
    expect(withNumbers([pages[0]], true)).toEqual([pages[0]]);
  });
});
