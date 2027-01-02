import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Looking around on Discover: the lists asked of Overseerr, and the routes that hand them out.
const { json } = vi.hoisted(() => ({ json: vi.fn() }));
vi.mock("@/lib/integrations/serviceClient", () => ({
  serviceClient: vi.fn(async (id: string) => ({ baseUrl: `http://${id}`, apiKey: "key", json })),
}));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({ getServiceSecret: vi.fn(), getServiceConfigs: vi.fn(async () => []) }));
// Plex is hidden from members.
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn(async () => (c: { id: string }) => c.id !== "plex") }));
vi.mock("@/lib/auth/sectionLevels", () => ({ getSectionLevels: vi.fn() }));
vi.mock("@/lib/media/seriesIds", () => ({
  discoverSeries: vi.fn(),
  withSeriesIds: vi.fn(async (items: { kind: string }[]) => items.map((i) => (i.kind === "series" ? { ...i, tvdbId: 77 } : i))),
}));

import { NextRequest } from "next/server";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { getSectionLevels } from "@/lib/auth/sectionLevels";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { bustBrowseLists, overseerrByGenre, overseerrGenres, overseerrUpcoming } from "@/lib/integrations/clients/overseerr-discover";
import { genreIn, outSoon, releaseLine } from "@/lib/discoverBrowse";
import { GET as soonGET } from "@/app/api/discover/soon/route";
import { GET as genresGET } from "@/app/api/discover/genres/route";
import { GET as genreGET } from "@/app/api/discover/genre/route";

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const info = { status: 5, mediaUrl: "https://plex.example/1", serviceUrl: "http://radarr.example/1" };

function upstream(url: string) {
  const path = url.replace("http://overseerr/api/v1/", "").split("?")[0];
  if (path === "discover/genreslider/movie") return { ok: [{ id: 9648, name: "Mystery", backdrops: ["/m.jpg"] }, { id: 18, name: "Drama" }] };
  if (path === "discover/genreslider/tv") return { ok: [{ id: 80, name: "Crime", backdrops: ["/c.jpg"] }] };
  if (path === "discover/movies/upcoming")
    return { ok: { totalPages: 3, results: [{ id: 1, title: "Later", releaseDate: day(20), mediaInfo: info }, { id: 2, title: "Gone", releaseDate: day(-9) }, { id: 3, title: "Undated" }] } };
  if (path === "discover/tv/upcoming") return { ok: { totalPages: 1, results: [{ id: 4, name: "Sooner", firstAirDate: day(5) }] } };
  if (path.includes("/genre/")) return { ok: { totalPages: 2, results: [{ id: 5, title: "In it", mediaInfo: info }] } };
  throw new Error(`unexpected ${url}`);
}

function as(levels: Partial<SectionLevels> = { requests: "read" }, role: "admin" | "user" = "user") {
  vi.mocked(getSessionUser).mockResolvedValue({ id: "me", name: "me", email: "me@x", role, groups: [], levels: role === "admin" ? ADMIN_LEVELS : { ...NO_LEVELS, ...levels } });
}
const get = (route: (r: NextRequest) => Promise<Response>, query = "") => route(new NextRequest(`http://aerie/api${query}`));
const asked = () => json.mock.calls.map((c) => String(c[0]).replace("http://overseerr/api/v1/", ""));

beforeEach(() => {
  vi.clearAllMocks();
  clearTtlCache();
  vi.mocked(auth).mockResolvedValue({ user: { email: "me@x" } } as never);
  vi.mocked(getServiceSecret).mockResolvedValue("secret");
  vi.mocked(getServiceConfigs).mockResolvedValue([{ id: "plex", active: true }] as never);
  json.mockImplementation(async (url: string) => upstream(url).ok);
  as();
});
afterEach(() => vi.useRealTimers());

describe("the lists", () => {
  it("are mapped with their day and kind, and kept an hour", async () => {
    const tv = await overseerrUpcoming("series");
    await overseerrUpcoming("series");
    expect(tv).toMatchObject({ page: 1, totalPages: 1, results: [{ id: "4", kind: "series", releaseDate: day(5) }] });
    await overseerrByGenre("movie", 18, 2);
    await overseerrByGenre("series", 80);
    expect(asked()).toEqual(["discover/tv/upcoming?page=1&language=en", "discover/movies/genre/18?page=2&language=en", "discover/tv/genre/80?page=1&language=en"]);
  });

  it("are read again after a request, the genres aren't", async () => {
    await Promise.all([overseerrUpcoming("movie"), overseerrGenres("movie")]);
    bustBrowseLists();
    await Promise.all([overseerrUpcoming("movie"), overseerrGenres("movie")]);
    expect(asked().filter((a) => a.startsWith("discover/movies/upcoming"))).toHaveLength(2);
    expect(asked().filter((a) => a.startsWith("discover/genreslider"))).toHaveLength(1);
  });
});

describe.each([
  ["soon", soonGET, ""],
  ["genres", genresGET, ""],
  ["genre", genreGET, "?kind=movie&id=18"],
] as const)("GET /api/discover/%s", (_name, route, query) => {
  it("needs a session and `requests` read", async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as never);
    expect((await get(route, query)).status).toBe(401);
    as({ library: "write", approvals: "write" });
    expect((await get(route, query)).status).toBe(403);
    expect(json).not.toHaveBeenCalled();
  });

  it("is unavailable without Overseerr and when it fails", async () => {
    vi.mocked(getServiceSecret).mockResolvedValueOnce(null);
    expect((await get(route, query)).status).toBe(503);
    expect(json).not.toHaveBeenCalled();
    json.mockRejectedValue(new Error("down at overseerr.lan"));
    const res = await get(route, query);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "unavailable" });
  });

  it("answers a previewing admin as a friend", async () => {
    as(undefined, "admin");
    vi.mocked(getSectionLevels).mockResolvedValue({ ...NO_LEVELS });
    expect((await get(route, `${query}${query ? "&" : "?"}as=friend`)).status).toBe(403);
  });
});

describe("GET /api/discover/soon", () => {
  it("mixes movies and series by date and leaves out what is past or has no day", async () => {
    const items = await (await get(soonGET)).json();
    expect(items.map((i: { title: string }) => i.title)).toEqual(["Sooner", "Later"]);
  });

  it("names no hidden service to a member, and gives a TVDB id only with `library` read", async () => {
    let items = await (await get(soonGET)).json();
    expect(items[1]).not.toHaveProperty("plexUrl");
    expect(items[1]).not.toHaveProperty("serviceUrl");
    expect(items[0]).not.toHaveProperty("tvdbId");
    as({ requests: "read", library: "read" });
    items = await (await get(soonGET)).json();
    expect(items[0].tvdbId).toBe(77);
    as(undefined, "admin");
    items = await (await get(soonGET)).json();
    expect(items[1]).toMatchObject({ plexUrl: info.mediaUrl, serviceUrl: info.serviceUrl });
  });

  it("gives one kind a page at a time", async () => {
    const body = await (await get(soonGET, "?kind=movie&page=2")).json();
    expect(body).toMatchObject({ page: 2, totalPages: 3, results: [{ title: "Later" }] });
    expect(asked()).toEqual(["discover/movies/upcoming?page=2&language=en"]);
  });

  it("still answers when one of the two lists fails", async () => {
    json.mockImplementation(async (url: string) => {
      if (url.includes("/tv/")) throw new Error("down");
      return upstream(url).ok;
    });
    expect((await (await get(soonGET)).json()).map((i: { title: string }) => i.title)).toEqual(["Later"]);
  });

  it.each(["?kind=tv", "?kind=movie&page=0", "?kind=movie&page=101", "?page=1%262"])("refuses %s", async (query) => {
    expect((await get(soonGET, query)).status).toBe(400);
    expect(json).not.toHaveBeenCalled();
  });
});

describe("GET /api/discover/genres", () => {
  it("lists both kinds and hides which service a picture is from", async () => {
    const genres = await (await get(genresGET)).json();
    expect(genres.map((g: { kind: string; name: string }) => `${g.kind} ${g.name}`)).toEqual(["movie Mystery", "movie Drama", "series Crime"]);
    expect(genres[0].backdrop).toMatch(/^\/api\/artwork\?svc=s\d/);
    expect(genres[1]).not.toHaveProperty("backdrop");
  });
});

describe("GET /api/discover/genre", () => {
  it("reads the page asked for and scrubs it for a member", async () => {
    const body = await (await get(genreGET, "?kind=movie&id=9648&page=2")).json();
    expect(body).toMatchObject({ page: 2, totalPages: 2, results: [{ title: "In it", kind: "movie" }] });
    expect(body.results[0]).not.toHaveProperty("plexUrl");
    expect(asked()).toContain("discover/movies/genre/9648?page=2&language=en");
  });

  it.each(["", "?kind=tv&id=18", "?kind=movie", "?kind=movie&id=18/../../user", "?kind=movie&id=18%3Fx", "?kind=movie&id=18&page=x", "?kind=movie&id=-1"])(
    "refuses %s before asking anything",
    async (query) => {
      expect((await get(genreGET, query)).status).toBe(400);
      expect(json).not.toHaveBeenCalled();
    },
  );

  it("asks only for a genre Overseerr lists", async () => {
    expect((await get(genreGET, "?kind=series&id=18")).status).toBe(404);
    expect(asked()).toEqual(["discover/genreslider/tv?language=en"]);
  });
});

describe("the words and choices", () => {
  const item = (releaseDate?: string) => ({ id: releaseDate ?? "x", title: "T", kind: "movie" as const, year: 2027, rating: 0, state: null, overview: "", releaseDate });

  it("keeps today and what follows, by date, and says from when", () => {
    const today = Date.UTC(2027, 0, 2);
    expect(outSoon([item("2027-01-15"), item("2027-01-01"), item(), item("2027-01-02")], today).map((i) => i.releaseDate)).toEqual(["2027-01-02", "2027-01-15"]);
    expect(releaseLine(item("2027-01-15"))).toBe("From 15 January");
    expect(releaseLine(item())).toBe("");
  });

  it("keeps the genre's name across kinds, else takes the first", () => {
    const genres = [
      { id: 1, kind: "movie" as const, name: "Drama" },
      { id: 2, kind: "series" as const, name: "Crime" },
      { id: 3, kind: "series" as const, name: "Drama" },
    ];
    expect(genreIn(genres, "series", "Drama")?.id).toBe(3);
    expect(genreIn(genres, "series", "Western")?.id).toBe(2);
    expect(genreIn([], "series", "Drama")).toBeUndefined();
  });
});
