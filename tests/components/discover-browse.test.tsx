import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import React from "react";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels }));
const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
const refresh = vi.hoisted(() => vi.fn());
const preview = vi.hoisted(() => ({ on: false }));
vi.mock("next/navigation", () => ({ useRouter: () => router, notFound: vi.fn() }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ user: { id: "me" }, levels: viewer.levels, role: "user", realRole: preview.on ? "admin" : "user" }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useRefresh: () => refresh }));
vi.mock("@/components/requests/RequestDialog", () => ({
  RequestDialog: ({ target, onSent, onClose }: { target: { tmdbId: number; kind: string }; onSent: (r: unknown) => void; onClose: () => void }) => (
    <div role="dialog" aria-label="request">
      <span data-testid="target">{`${target.kind}-${target.tmdbId}`}</span>
      <button onClick={() => onSent({ ok: false })}>fail</button>
      <button onClick={() => onSent({ ok: true, autoApproved: false })}>send</button>
      <button onClick={onClose}>close</button>
    </div>
  ),
}));

import { OutSoon } from "@/components/views/discover/OutSoon";
import { GenreRow } from "@/components/views/discover/GenreRow";
import { GenrePage, SoonPage } from "@/components/views/discover/BrowsePage";

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const title = (id: string, over: Record<string, unknown> = {}) => ({ id, title: `Title ${id}`, kind: "movie", year: 2027, rating: 0, state: null, overview: "", releaseDate: inDays(10), ...over });
const genres = [
  ...["Mystery", "Drama", "Comedy", "Family", "Crime", "Action", "Western"].map((name, i) => ({ id: i + 1, kind: "movie", name, ...(i === 0 ? { backdrop: "/api/artwork?svc=s1&ref=%2Fm.jpg" } : {}) })),
  { id: 20, kind: "series", name: "Animation" },
  { id: 21, kind: "series", name: "Drama" },
];

const routes: Record<string, unknown> = {};
const fetchMock = vi.fn(async (url: string) => (url in routes ? new Response(JSON.stringify(routes[url])) : new Response("{}", { status: 503 })));
const GENRE = "/api/discover/genre?kind=movie&id=1&page=";

beforeEach(() => {
  viewer.levels = { ...NO_LEVELS, requests: "write", library: "read" };
  for (const key of Object.keys(routes)) delete routes[key];
  routes["/api/discover/genres"] = genres;
  preview.on = false;
  router.replace.mockClear();
  refresh.mockClear();
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("Out soon", () => {
  const onRequest = vi.fn();

  it("shows at most 12 from today on, by date, with the day and the state", async () => {
    routes["/api/discover/soon"] = [
      title("past", { releaseDate: inDays(-2) }),
      ...Array.from({ length: 14 }, (_, i) => title(String(i + 1), { releaseDate: inDays(i), state: i === 0 ? "pending" : null })),
    ];
    render(<OutSoon sent={{}} onRequest={onRequest} />);
    const row = await screen.findByRole("list", { name: "Out soon" });
    const names = within(row).getAllByRole("link").map((a) => a.textContent);
    expect(names).toHaveLength(12);
    expect(names[0]).toBe("Title 1");
    expect(within(row).getByText("On its way")).toBeInTheDocument();
    expect(within(row).getAllByText(/^From \d+ [A-Z][a-z]+$/)).toHaveLength(12);
    expect(screen.getByRole("link", { name: "See all" })).toHaveAttribute("href", "/discover/soon");
    fireEvent.click(screen.getByRole("button", { name: "Request Title 2" }));
    expect(onRequest).toHaveBeenCalledWith(expect.objectContaining({ id: "2" }));
  });

  it("stays away when it can't be read", async () => {
    render(<OutSoon sent={{}} />);
    await act(async () => {});
    expect(screen.queryByRole("region", { name: "Out soon" })).toBeNull();
  });
});

describe("Browse by genre", () => {
  it("shows six movie genres, and the rest on request", async () => {
    render(<GenreRow />);
    const row = await screen.findByRole("list", { name: "Browse by genre" });
    expect(within(row).getAllByRole("link")).toHaveLength(6);
    expect(within(row).getByRole("link", { name: "Mystery" })).toHaveAttribute("href", "/discover/genre/movie/1");
    const all = screen.getByRole("button", { name: "All genres" });
    fireEvent.click(all);
    expect(within(row).getAllByRole("link")).toHaveLength(7);
    expect(all).toHaveAttribute("aria-expanded", "true");
    fireEvent.error(row.querySelector("img")!);
    expect(row.querySelector("img")).toBeNull();
  });

  it("stays away when it can't be read", async () => {
    delete routes["/api/discover/genres"];
    render(<GenreRow />);
    await act(async () => {});
    expect(screen.queryByRole("region", { name: "Browse by genre" })).toBeNull();
  });
});

describe("a genre's page", () => {
  beforeEach(() => {
    routes[`${GENRE}1`] = { page: 1, totalPages: 2, results: [title("1", { state: "available" }), title("2")] };
    routes[`${GENRE}2`] = { page: 2, totalPages: 2, results: [title("2"), title("3")] };
  });

  it("names the genre, leads back, and switches kind and genre", async () => {
    render(<GenrePage kind="movie" id={2} />);
    await screen.findByRole("heading", { name: "Drama" });
    expect(screen.getByRole("link", { name: "Discover" })).toHaveAttribute("href", "/");
    // Series have a genre of the same name.
    expect(screen.getByRole("link", { name: "Series" })).toHaveAttribute("href", "/discover/genre/series/21");
    fireEvent.change(screen.getByRole("combobox", { name: "Genre" }), { target: { value: "3" } });
    expect(router.replace).toHaveBeenCalledWith("/discover/genre/movie/3");
  });

  it("goes to the other kind's first genre when it has none of that name", async () => {
    render(<GenrePage kind="movie" id={1} />);
    expect(await screen.findByRole("link", { name: "Series" })).toHaveAttribute("href", "/discover/genre/series/20");
  });

  it("lists the titles, asks for one, and shows more", async () => {
    render(<GenrePage kind="movie" id={1} />);
    const grid = await screen.findByRole("list", { name: "Mystery" });
    expect(within(grid).getByText("In the library")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Request Title 2" }));
    expect(screen.getByTestId("target")).toHaveTextContent("movie-2");
    fireEvent.click(screen.getByRole("button", { name: "fail" }));
    expect(screen.getByRole("button", { name: "Request Title 2" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "send" }));
    fireEvent.click(screen.getByRole("button", { name: "close" }));
    expect(within(grid).getByText("On its way")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Show more" })));
    expect(within(grid).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it("keeps the titles and the button when the next page fails", async () => {
    delete routes[`${GENRE}2`];
    render(<GenrePage kind="movie" id={1} />);
    await screen.findByRole("list", { name: "Mystery" });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Show more" })));
    expect(screen.getByRole("alert")).toHaveTextContent("couldn’t be read");
    expect(screen.getByRole("button", { name: "Show more" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Title 1" })).toBeInTheDocument();
  });

  it("has no Request buttons without `requests` write", async () => {
    viewer.levels = { ...NO_LEVELS, requests: "read" };
    render(<GenrePage kind="movie" id={1} />);
    await screen.findByRole("list", { name: "Mystery" });
    expect(screen.queryByRole("button", { name: /^Request/ })).toBeNull();
  });

  it("says in one sentence that it can't be shown", async () => {
    delete routes["/api/discover/genres"];
    render(<GenrePage kind="movie" id={1} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("This can’t be shown right now");
  });

  it("does not call a genre missing when its kind's list failed", async () => {
    routes["/api/discover/genres"] = genres.filter((g) => g.kind === "movie");
    render(<GenrePage kind="series" id={21} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("This can’t be shown right now");
  });

  it("says so when the titles can't be read, and when there is no such genre", async () => {
    delete routes[`${GENRE}1`];
    const first = render(<GenrePage kind="movie" id={1} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("This can’t be shown right now");
    first.unmount();
    render(<GenrePage kind="movie" id={999} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("There is no such genre.");
  });
});

describe("while an admin previews as a member", () => {
  it("asks every list once for a friend's answer", async () => {
    preview.on = true;
    render(
      <>
        <OutSoon sent={{}} />
        <GenreRow />
        <GenrePage kind="movie" id={1} />
        <SoonPage kind="movie" />
      </>,
    );
    await act(async () => {});
    const asked = fetchMock.mock.calls.map((c) => c[0]);
    expect(asked).toEqual(expect.arrayContaining(["/api/discover/soon?as=friend", "/api/discover/genres?as=friend", "/api/discover/soon?kind=movie&as=friend&page=1"]));
    expect(asked.filter((u) => u.split("as=friend").length !== 2)).toEqual([]);
  });
});

describe("the Out soon page", () => {
  it("has the two kinds, no select, and the day under each title", async () => {
    routes["/api/discover/soon?kind=movie&page=1"] = { page: 1, totalPages: 1, results: [title("1"), title("old", { releaseDate: inDays(-3) })] };
    render(<SoonPage kind="movie" />);
    const grid = await screen.findByRole("list", { name: "Out soon" });
    expect(within(grid).getAllByRole("listitem")).toHaveLength(1);
    expect(within(grid).getByText(/^From /)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Series" })).toHaveAttribute("href", "/discover/soon?kind=series");
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("says when nothing is announced", async () => {
    routes["/api/discover/soon?kind=series&page=1"] = { page: 1, totalPages: 1, results: [] };
    render(<SoonPage kind="series" />);
    expect(await screen.findByText("Nothing new is announced.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Movies" })).toHaveAttribute("href", "/discover/soon");
  });
});
