// The library index: the real route handler and the real action against a stubbed fetch.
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
import { setMonitored } from "@/app/(portal)/library/actions";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { ensureDb } from "@/lib/db/bootstrap";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { episodeSharpness } from "@/lib/media/requestQuality";
import type { LibraryPage } from "@/lib/media/libraryTypes";

const signIn = (role: "admin" | "user", levels: Partial<SectionLevels>) =>
  vi.mocked(getSessionUser).mockResolvedValue({ id: "u1", role, groups: [], levels: { ...NO_LEVELS, ...levels } } as never);
const admin = () => signIn("admin", ADMIN_LEVELS);
const reader = () => signIn("user", { library: "read" });

const GiB = 1024 ** 3;
const poster = (id: number) => [{ coverType: "poster", url: `/radarr/MediaCover/${id}/poster.jpg?lastWrite=1` }];
const file = (resolution: number, cutoff = false) => ({ qualityCutoffNotMet: cutoff, quality: { quality: { resolution } } });

// name → state: Amélie complete and below cutoff, Brazil missing, Cube unreleased, Dune unmonitored.
const movies = [
  { id: 1, tmdbId: 11, title: "Amélie", sortTitle: "amelie", originalTitle: "Le Fabuleux Destin d'Amélie Poulain", year: 2001, added: "2026-01-04T00:00:00Z", monitored: true, hasFile: true, sizeOnDisk: 8 * GiB, qualityProfileId: 1, movieFile: file(1080, true), images: poster(1) },
  { id: 2, tmdbId: 12, title: "Brazil", year: 1985, added: "2026-01-03T00:00:00Z", monitored: true, hasFile: false, isAvailable: true, qualityProfileId: 1 },
  { id: 3, tmdbId: 13, title: "Cube", year: 2027, added: "2026-01-02T00:00:00Z", monitored: true, hasFile: false, isAvailable: false },
  { id: 4, tmdbId: 14, title: "Dune", added: "2026-01-01T00:00:00Z", monitored: false, hasFile: false, images: [{ coverType: "poster", remoteUrl: "https://cdn.example/d.jpg" }] },
];
// Elbow partial, Fargo complete, Gomorra missing, Heimat unreleased, Ikon unmonitored (aired, nothing followed).
const shows = [
  { id: 21, tvdbId: 201, title: "Elbow", year: 2020, added: "2026-02-05T00:00:00Z", monitored: true, qualityProfileId: 2, statistics: { episodeFileCount: 3, episodeCount: 8, sizeOnDisk: 3 * GiB } },
  { id: 22, tvdbId: 202, title: "Fargo", year: 2014, added: "2026-02-04T00:00:00Z", monitored: true, qualityProfileId: 2, statistics: { episodeFileCount: 8, episodeCount: 8, sizeOnDisk: 20 * GiB } },
  { id: 23, tvdbId: 203, title: "Gomorra", year: 2014, added: "2026-02-03T00:00:00Z", monitored: true, statistics: { episodeFileCount: 0, episodeCount: 6, sizeOnDisk: 0 } },
  { id: 24, tvdbId: 204, title: "Heimat", year: 2027, added: "2026-02-02T00:00:00Z", monitored: true, statistics: { episodeFileCount: 0, episodeCount: 0 } },
  { id: 25, tvdbId: 205, title: "Ikon", year: 1999, added: "2026-02-01T00:00:00Z", monitored: true, previousAiring: "1999-01-01T00:00:00Z", statistics: { episodeFileCount: 0, episodeCount: 0 } },
];

let fail: (url: URL) => boolean = () => false;
const asked: string[] = [];

const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
  const url = new URL(input);
  if (init?.method && init.method !== "GET") return new Response(null, { status: 202 });
  asked.push(url.host.split(".")[0] + url.pathname);
  if (fail(url)) return Response.json({ message: "down" }, { status: 500 });
  const p = url.pathname;
  if (p === "/api/v3/movie") return Response.json(url.searchParams.has("tmdbId") ? [movies[0]] : movies);
  if (p === "/api/v3/series") return Response.json(shows);
  // Two pages, so that all of them have to be read.
  if (p === "/api/v3/wanted/cutoff") {
    const page = Number(url.searchParams.get("page"));
    return Response.json({ totalRecords: 1001, records: page === 1 ? [{ seriesId: 22 }] : [{ seriesId: 21 }] });
  }
  if (p === "/api/v3/qualityprofile") return Response.json([{ id: 1, name: "HD" }, { id: 2, name: "UHD" }]);
  if (p === "/api/v3/episodefile") return Response.json([file(720), file(2160)]);
  return new Response(null, { status: 404 });
});

const get = async (query = "") => {
  const res = await GET(new NextRequest(`http://app/api/library?${query}`));
  return { res, body: (await res.json()) as LibraryPage };
};
const titles = async (query: string) => (await get(query)).body.items.map((i) => i.title);

beforeAll(() => ensureDb());

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  clearTtlCache();
  asked.length = 0;
  fail = () => false;
  vi.mocked(auth).mockResolvedValue({ user: { id: "u1" } } as never);
  vi.mocked(getServiceConfigs).mockResolvedValue([
    { id: "radarr", name: "Radarr", cat: "automation", host: "radarr.lan", active: true },
    { id: "sonarr", name: "Sonarr", cat: "automation", host: "sonarr.lan", active: true },
  ] as never);
  vi.mocked(getServiceSecret).mockResolvedValue("secret-key");
  vi.mocked(getServiceAccess).mockResolvedValue(() => true);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  admin();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("GET /api/library", () => {
  it("answers 401 without a session and 403 without `library` read, asking nobody", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await get()).res.status).toBe(401);
    vi.mocked(auth).mockResolvedValue({ user: { id: "u1" } } as never);
    signIn("user", { downloads: "write" });
    expect((await get()).res.status).toBe(403);
    expect(asked).toEqual([]);
  });

  it.each(["kind=music", "filter=all", "filter=", "sort=rating", "dir=up", "page=0", "page=1.5", "pageSize=101", "pageSize=x", `q=${"a".repeat(201)}`])(
    "answers 400 for %s",
    async (query) => {
      expect((await get(query)).res.status).toBe(400);
      expect(asked).toEqual([]);
    },
  );

  it("describes every title, with its state", async () => {
    const { res, body } = await get();
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(body.items.map((i) => [i.title, i.state])).toEqual([
      ["Amélie", "complete"],
      ["Brazil", "missing"],
      ["Cube", "unreleased"],
      ["Dune", "unmonitored"],
      ["Elbow", "partial"],
      ["Fargo", "complete"],
      ["Gomorra", "missing"],
      ["Heimat", "unreleased"],
      ["Ikon", "unmonitored"],
    ]);
    // Only a partly-here series says how much of it is here.
    expect(body.items.flatMap((i) => (i.episodes ? [[i.title, i.episodes]] : []))).toEqual([["Elbow", { have: 3, wanted: 8 }]]);
    expect(body.items[0]).toEqual({
      kind: "movie",
      serviceId: "radarr",
      tmdbId: 11,
      title: "Amélie",
      sortTitle: "amelie",
      originalTitle: "Le Fabuleux Destin d'Amélie Poulain",
      year: 2001,
      poster: `/api/artwork?svc=radarr&ref=${encodeURIComponent("/radarr/MediaCover/1/poster.jpg?lastWrite=1")}&size=small`,
      added: "2026-01-04T00:00:00Z",
      sizeBytes: 8 * GiB,
      monitored: true,
      qualityProfile: "HD",
      resolution: "1080p",
      belowCutoff: true,
      state: "complete",
    });
    // Only a local cover goes through the artwork route; a series' resolution comes from its files.
    expect(body.items[3].poster).toBeUndefined();
    expect(body.items.find((i) => i.title === "Elbow")).toMatchObject({ tvdbId: 201, resolution: "2160p", belowCutoff: true });
    expect(body.total).toBe(9);
    expect(body.counts).toEqual({
      movie: { all: 4, missing: 1, cutoff: 1, unmonitored: 1 },
      series: { all: 5, missing: 2, cutoff: 2, unmonitored: 1 },
    });
    expect(body.sources).toEqual([
      { id: "radarr", kind: "movie", name: "Radarr", ok: true },
      { id: "sonarr", kind: "series", name: "Sonarr", ok: true },
    ]);
    expect(JSON.stringify(body)).not.toMatch(/secret-key|radarr\.lan/);
  });

  it("filters by kind and by each filter", async () => {
    expect(await titles("kind=series")).toEqual(["Elbow", "Fargo", "Gomorra", "Heimat", "Ikon"]);
    expect(await titles("filter=missing")).toEqual(["Brazil", "Elbow", "Gomorra"]);
    expect(await titles("filter=cutoff")).toEqual(["Amélie", "Elbow", "Fargo"]);
    // Ikon is followed as a series, but no aired season of it is.
    expect(await titles("filter=unmonitored")).toEqual(["Dune", "Ikon"]);
    expect(await titles("filter=cutoff&kind=movie")).toEqual(["Amélie"]);
  });

  it("lists everything it calls unmonitored under that filter", async () => {
    const called = (await get()).body.items.filter((i) => i.state === "unmonitored").map((i) => i.title);
    expect(called).toEqual(["Dune", "Ikon"]);
    expect(await titles("filter=unmonitored")).toEqual(expect.arrayContaining(called));
  });

  it("shares a series' files with the list of requests, so Sonarr is asked once", async () => {
    await get("kind=series");
    const reads = () => asked.filter((a) => a === "sonarr/api/v3/episodefile").length;
    const before = reads();
    expect(before).toBeGreaterThan(0);
    const files = await episodeSharpness([21]);
    expect(files.get(21)?.map((f) => f.sharpness)).toEqual(["720p", "4K"]);
    expect(reads()).toBe(before);
  });

  it("starts no more file reads once the page has stopped waiting", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    const many = Array.from({ length: 20 }, (_, i) => ({ id: 100 + i, tvdbId: 900 + i, title: `S${i}`, statistics: { episodeFileCount: 1, episodeCount: 1 } }));
    const answers: (() => void)[] = [];
    let reads = 0;
    vi.stubGlobal("fetch", async (input: string) => {
      const path = new URL(input).pathname;
      if (path === "/api/v3/series") return Response.json(many);
      if (path !== "/api/v3/episodefile") return fetchMock(input);
      reads++;
      return new Promise<Response>((done) => answers.push(() => done(Response.json([file(1080)]))));
    });
    const page = get("kind=series");
    await vi.advanceTimersByTimeAsync(3_500);
    expect((await page).body.items[0].resolution).toBeUndefined();
    answers.forEach((answer) => answer());
    await vi.advanceTimersByTimeAsync(100);
    expect(reads).toBe(8);
  });

  it("sorts by title, added, year and size, what has no value last", async () => {
    expect(await titles("kind=movie&sort=title&dir=desc")).toEqual(["Dune", "Cube", "Brazil", "Amélie"]);
    expect(await titles("kind=movie&sort=added")).toEqual(["Amélie", "Brazil", "Cube", "Dune"]);
    expect(await titles("kind=movie&sort=added&dir=asc")).toEqual(["Dune", "Cube", "Brazil", "Amélie"]);
    expect(await titles("kind=movie&sort=year")).toEqual(["Cube", "Amélie", "Brazil", "Dune"]);
    expect(await titles("kind=movie&sort=year&dir=asc")).toEqual(["Brazil", "Amélie", "Cube", "Dune"]);
    expect(await titles("sort=size&pageSize=3")).toEqual(["Fargo", "Amélie", "Elbow"]);
  });

  it("pages without overlap, ties included", async () => {
    const pages = [];
    for (let page = 1; page <= 4; page++) pages.push(...(await titles(`sort=size&dir=asc&pageSize=3&page=${page}`)));
    expect(pages).toHaveLength(9);
    expect(new Set(pages).size).toBe(9);
    expect((await get("page=2&pageSize=4")).body).toMatchObject({ total: 9, page: 2, pageSize: 4 });
    expect(await titles("page=9")).toEqual([]);
  });

  it("searches without regard to case or accents, in the original title too", async () => {
    expect(await titles("q=AMELIE")).toEqual(["Amélie"]);
    expect(await titles("q=fabuleux+destin")).toEqual(["Amélie"]);
    expect(await titles("q=am%C3%A9lie+poulain")).toEqual(["Amélie"]);
    expect(await titles("q=%26")).toEqual([]);
    expect((await get("q=brazil")).body.counts.movie.all).toBe(4);
  });

  it("gives a reader no size, profile or monitoring", async () => {
    reader();
    const { body } = await get();
    for (const item of body.items) {
      for (const key of ["sizeBytes", "monitored", "qualityProfile", "belowCutoff"]) expect(item).not.toHaveProperty(key);
      expect(item.state).not.toBe("unmonitored");
    }
    expect(body.counts).toEqual({ movie: { all: 4, missing: 2 }, series: { all: 5, missing: 3 } });
    expect(await titles("filter=missing&kind=movie")).toEqual(["Brazil", "Dune"]);
  });

  it.each(["filter=cutoff", "filter=unmonitored", "sort=size"])("refuses a reader %s", async (query) => {
    reader();
    expect((await get(query)).res.status).toBe(403);
    expect(asked).toEqual([]);
  });

  it("names no hidden service to someone else", async () => {
    signIn("user", { library: "write" });
    vi.mocked(getServiceAccess).mockResolvedValue((s) => s.id !== "radarr");
    const { body } = await get();
    expect(body.items[0]).toMatchObject({ serviceId: "s6", poster: expect.stringContaining("svc=s6") });
    expect(body.sources[0]).toEqual({ id: "s6", kind: "movie", name: "Movies", ok: true });
    expect(JSON.stringify(body)).not.toMatch(/radarr/i);
  });

  it("shows Radarr's titles while Sonarr fails, and says which is down", async () => {
    fail = (url) => url.host.startsWith("sonarr");
    const { res, body } = await get();
    expect(res.status).toBe(200);
    expect(body.items.map((i) => i.kind)).toEqual(["movie", "movie", "movie", "movie"]);
    expect(body.sources.map((s) => [s.id, s.ok])).toEqual([["radarr", true], ["sonarr", false]]);
  });

  it("keeps the series when only the cutoff list fails, and says so", async () => {
    fail = (url) => url.pathname === "/api/v3/wanted/cutoff";
    const { body } = await get("kind=series");
    expect(body.total).toBe(5);
    expect(body.sources[1].ok).toBe(false);
  });

  it("says a service is down although the old copy is still shown, and up again after", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-03-01T12:00:00Z") });
    await get();
    asked.length = 0;
    await get();
    expect(asked).not.toContain("radarr/api/v3/movie");

    vi.setSystemTime(Date.now() + 6 * 60_000);
    fail = (url) => url.host.startsWith("radarr");
    const { body } = await get("kind=movie");
    expect(body.total).toBe(4);
    expect(body.sources[0].ok).toBe(false);

    fail = () => false;
    expect((await get("kind=movie")).body.sources[0].ok).toBe(true);
  });

  it("leaves out a service that isn't set up", async () => {
    vi.mocked(getServiceSecret).mockImplementation(async (id) => (id === "sonarr" ? null : "secret-key"));
    const { body } = await get();
    expect(body.sources.map((s) => s.id)).toEqual(["radarr"]);
    expect(body.counts.series.all).toBe(0);
    expect(asked.some((a) => a.startsWith("sonarr"))).toBe(false);
  });

  it("is read again after a change made through the action", async () => {
    await get();
    asked.length = 0;
    expect(await setMonitored({ kind: "movie", tmdbId: 11 }, false)).toEqual({ ok: true });
    asked.length = 0;
    await get();
    expect(asked).toContain("radarr/api/v3/movie");
    expect(asked).not.toContain("sonarr/api/v3/series");
  });
});
