// The genre filter through GET /api/library, against a stubbed Radarr and Sonarr.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn() }));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(),
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `http://${id}.lan`, apiKey: "secret-key", insecureTls: false })),
  getServiceSecret: vi.fn(),
  getDeploymentSetting: vi.fn(async () => null),
}));

import { GET } from "@/app/api/library/route";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { ADMIN_LEVELS } from "@/lib/auth/sections";
import { ensureDb } from "@/lib/db/bootstrap";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { countGenres, genreKey, genreLabel, genresOf } from "@/lib/media/genres";
import type { LibraryPage } from "@/lib/media/libraryTypes";

// Radarr and Sonarr spell science fiction differently; Sonarr also joins it with fantasy.
const movies = [
  { id: 1, tmdbId: 11, title: "Alpha", genres: ["Science Fiction", "Drama"], hasFile: true, monitored: true },
  { id: 2, tmdbId: 12, title: "Bravo", genres: ["Drama"], hasFile: false, isAvailable: true, monitored: true },
  { id: 3, tmdbId: 13, title: "Charlie", hasFile: true, monitored: true },
];
const shows = [
  { id: 21, tvdbId: 201, title: "Delta", genres: ["Sci-Fi & Fantasy"], monitored: true, statistics: { episodeFileCount: 1, episodeCount: 1 } },
  { id: 22, tvdbId: 202, title: "Echo", genres: ["Sci-Fi", "Science Fiction", "Drama"], monitored: true, statistics: { episodeFileCount: 0, episodeCount: 4 } },
];

const fetchMock = vi.fn(async (input: string) => {
  const p = new URL(input).pathname;
  if (p === "/api/v3/movie") return Response.json(movies);
  if (p === "/api/v3/series") return Response.json(shows);
  if (p === "/api/v3/wanted/cutoff") return Response.json({ totalRecords: 0, records: [] });
  return Response.json([]);
});

const get = async (query: string) => {
  const res = await GET(new NextRequest(`http://app/api/library?sort=title&${query}`));
  return { res, body: (await res.json()) as LibraryPage };
};
const titles = (body: LibraryPage) => body.items.map((i) => i.title);

beforeAll(() => ensureDb());
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  clearTtlCache();
  vi.mocked(auth).mockResolvedValue({ user: { id: "u1" } } as never);
  vi.mocked(getSessionUser).mockResolvedValue({ id: "u1", role: "admin", groups: [], levels: ADMIN_LEVELS } as never);
  vi.mocked(getServiceConfigs).mockResolvedValue([
    { id: "radarr", name: "Radarr", cat: "automation", host: "radarr.lan", active: true },
    { id: "sonarr", name: "Sonarr", cat: "automation", host: "sonarr.lan", active: true },
  ] as never);
  vi.mocked(getServiceSecret).mockResolvedValue("secret-key");
});
afterEach(() => vi.unstubAllGlobals());

describe("GET /api/library?genre=", () => {
  it("takes both kinds, whatever each service calls the genre", async () => {
    const { body } = await get("genre=sci-fi");
    expect(titles(body)).toEqual(["Alpha", "Delta", "Echo"]);
    expect(body.total).toBe(3);
    expect(titles((await get("genre=fantasy")).body)).toEqual(["Delta"]);
  });

  it("works with a search, a chip and an order", async () => {
    expect(titles((await get("genre=drama&q=echo")).body)).toEqual(["Echo"]);
    expect(titles((await get("genre=drama&kind=movie&dir=desc")).body)).toEqual(["Bravo", "Alpha"]);
    expect(titles((await get("genre=drama&filter=missing")).body)).toEqual(["Bravo", "Echo"]);
  });

  it("counts the chips within the genre, and lists the genres of the kind, most first", async () => {
    const { body } = await get("genre=fantasy&q=zzz");
    expect(body.counts.movie.all).toBe(0);
    expect(body.counts.series.all).toBe(1);
    // The list says nothing of the chosen genre or the search.
    expect(body.genres).toEqual([
      { key: "drama", name: "Drama", count: 3 },
      { key: "sci-fi", name: "Sci-Fi", count: 3 },
      { key: "fantasy", name: "Fantasy", count: 1 },
    ]);
    expect((await get("kind=movie")).body.genres).toEqual([
      { key: "drama", name: "Drama", count: 2 },
      { key: "sci-fi", name: "Sci-Fi", count: 1 },
    ]);
  });

  it("gives an empty list, not an error, for a genre nothing has", async () => {
    const { res, body } = await get("genre=western");
    expect(res.status).toBe(200);
    expect(body.items).toEqual([]);
    expect(body.total).toBe(0);
    expect(body.counts.movie.all).toBe(0);
  });

  it("doesn't add the genres to the entries, and refuses an endless key", async () => {
    expect((await get("genre=drama")).body.items[0]).not.toHaveProperty("genres");
    expect((await get(`genre=${"x".repeat(201)}`)).res.status).toBe(400);
  });
});

describe("genres", () => {
  it("makes one genre of different spellings, each once", () => {
    expect(genresOf(["Science Fiction", "Sci-Fi", "SciFi"])).toEqual([{ key: "sci-fi", name: "Sci-Fi" }]);
    expect(genresOf(["Action & Adventure", "Game Show", " "]).map((g) => g.key)).toEqual(["action", "adventure", "game-show"]);
    expect(genresOf(undefined)).toEqual([]);
  });

  it("takes a genre typed by hand, and any name a service may send", () => {
    expect(genreKey("Science Fiction")).toBe("sci-fi");
    expect(genreKey(" Drama ")).toBe("drama");
    expect(genresOf(["constructor"])).toEqual([{ key: "constructor", name: "constructor" }]);
  });

  it("names a key nothing has, and counts", () => {
    expect(genreLabel("film-noir")).toBe("Film Noir");
    expect(genreLabel("sci-fi")).toBe("Sci-Fi");
    expect(countGenres([{ genres: genresOf(["B"]) }, { genres: genresOf(["A"]) }]).map((g) => g.name)).toEqual(["A", "B"]);
  });
});
