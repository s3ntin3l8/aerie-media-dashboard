// Film series: the real routes, and the movie's link to its series, against a stubbed fetch.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/auth/sectionLevels", () => ({ getSectionLevels: vi.fn() }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn() }));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(),
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `http://${id}.lan`, apiKey: "secret-key", insecureTls: false })),
  getServiceSecret: vi.fn(),
  getDeploymentSetting: vi.fn(async () => null),
}));

import { GET as listGET } from "@/app/api/library/collections/route";
import { GET as oneGET } from "@/app/api/library/collections/[id]/route";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { getSectionLevels } from "@/lib/auth/sectionLevels";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { ensureDb } from "@/lib/db/bootstrap";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { bustBrowseLists } from "@/lib/integrations/clients/overseerr-discover";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { getMovieTitle } from "@/lib/media/title";
import type { CollectionDetail, CollectionList } from "@/lib/media/collectionTypes";

const signIn = (role: "admin" | "user", levels: Partial<SectionLevels>) =>
  vi.mocked(getSessionUser).mockResolvedValue({ id: "u1", role, groups: [], levels: { ...NO_LEVELS, ...levels } } as never);

const poster = (id: number) => [{ coverType: "poster", url: `/radarr/MediaCover/${id}/poster.jpg?lastWrite=1` }];
const movie = (tmdbId: number, title: string, year: number, hasFile: boolean) => ({
  id: tmdbId, tmdbId, title, year, hasFile, monitored: true, qualityProfileId: 1, path: `/data/movies/${title}`, images: poster(tmdbId),
  ...(hasFile ? { movieFile: { quality: { quality: { resolution: 2160 } } } } : {}),
});
const movies = [movie(11, "Alpha", 2001, true), movie(12, "Beta", 2003, true), movie(21, "Delta", 2010, true), movie(31, "Lone", 2011, true), movie(41, "Unheld", 2012, false)];
const part = (tmdbId: number, title: string, year: number) => ({ tmdbId, title, year, images: poster(tmdbId) });
const collections = [
  { tmdbId: 500, title: "Whole", movies: [part(12, "Beta", 2003), part(11, "Alpha", 2001)] },
  { tmdbId: 600, title: "Gappy", overview: "Three of them.", movies: [part(23, "Zeta", 2020), part(21, "Delta", 2010), part(22, "Eps", 2015)] },
  // Neither counts: a single movie, and none of them here.
  { tmdbId: 700, title: "Single", movies: [part(31, "Lone", 2011)] },
  { tmdbId: 800, title: "Nothing here", movies: [part(41, "Unheld", 2012), part(42, "Other", 2013)] },
];
const seerr = { parts: [{ id: 21, title: "Delta" }, { id: 22, title: "Eps", mediaInfo: { status: 2 } }, { id: 23, title: "Zeta" }] };

let fail: (url: URL) => boolean = () => false;
const asked: string[] = [];

const fetchMock = vi.fn(async (input: string) => {
  const url = new URL(input);
  asked.push(url.host.split(".")[0] + url.pathname);
  if (fail(url)) return Response.json({ message: "down" }, { status: 500 });
  const p = url.pathname;
  if (p === "/api/v3/movie") {
    const one = url.searchParams.get("tmdbId");
    const found = movies.find((m) => m.tmdbId === Number(one));
    return Response.json(one ? (found ? [{ ...found, collection: { tmdbId: found.tmdbId === 31 ? 700 : 600, title: found.tmdbId === 31 ? "Single" : "Gappy" } }] : []) : movies);
  }
  if (p === "/api/v3/collection") return Response.json(collections);
  if (p === "/api/v3/qualityprofile") return Response.json([{ id: 1, name: "HD" }]);
  if (p === "/api/v1/collection/600") return Response.json(seerr);
  if (p === "/api/v3/history/movie") return Response.json([]);
  return new Response(null, { status: 404 });
});

const list = async (query = "") => {
  const res = await listGET(new NextRequest(`http://app/api/library/collections?${query}`));
  return { res, body: (await res.json()) as CollectionList };
};
const one = async (id: string, query = "") => {
  const res = await oneGET(new NextRequest(`http://app/api/library/collections/${id}?${query}`), { params: Promise.resolve({ id }) });
  return { res, body: (await res.json()) as CollectionDetail };
};

const services = (ids: string[]) => {
  vi.mocked(getServiceConfigs).mockResolvedValue(ids.map((id) => ({ id, name: id, cat: "automation", host: `${id}.lan`, active: true })) as never);
  vi.mocked(getServiceSecret).mockImplementation(async (id: string) => (ids.includes(id) ? "secret-key" : null));
};

beforeAll(() => ensureDb());
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  clearTtlCache();
  asked.length = 0;
  fail = () => false;
  vi.mocked(auth).mockResolvedValue({ user: { id: "u1" } } as never);
  services(["radarr", "overseerr"]);
  signIn("admin", ADMIN_LEVELS);
});
afterEach(() => vi.unstubAllGlobals());

describe("the list of film series", () => {
  it("counts two movies with one of them here, and puts those with something missing first", async () => {
    const { body } = await list();
    expect(body).toMatchObject({ configured: true, total: 2 });
    expect(body.items.map((c) => [c.name, c.here, c.total])).toEqual([["Gappy", 1, 3], ["Whole", 2, 2]]);
    // Here first, then the others by year.
    expect(body.items[0].posters.map((p) => p.here)).toEqual([true, false, false]);
    expect(body.items[0].posters[0].art).toContain("MediaCover%2F21");
    expect(body.items[0].posters[1].art).toContain("MediaCover%2F22");
  });

  it("searches the names and keeps the total", async () => {
    const { body } = await list("q=who");
    expect(body.items.map((c) => c.name)).toEqual(["Whole"]);
    expect(body.total).toBe(2);
    expect((await list(`q=${"x".repeat(201)}`)).res.status).toBe(400);
  });

  it("says there is nothing to show without Radarr, and asks no one", async () => {
    services(["overseerr"]);
    expect((await list()).body).toEqual({ configured: false, total: 0, items: [] });
    expect(asked).toEqual([]);
    expect((await one("600")).res.status).toBe(404);
  });

  it("is unavailable when Radarr doesn't answer", async () => {
    fail = (u) => u.pathname === "/api/v3/collection";
    expect((await list()).res.status).toBe(503);
    expect((await one("600")).res.status).toBe(503);
  });

  it("is refused without library read, also to an admin previewing a member without it", async () => {
    signIn("user", { requests: "write" });
    expect((await list()).res.status).toBe(403);
    expect((await one("600")).res.status).toBe(403);
    expect(asked).toEqual([]);
    // An admin previewing a member, who here has no library.
    signIn("admin", ADMIN_LEVELS);
    vi.mocked(getSectionLevels).mockResolvedValue({ ...NO_LEVELS, requests: "write" });
    expect((await list("as=friend")).res.status).toBe(403);
    expect((await one("600", "as=friend")).res.status).toBe(403);
    expect(asked).toEqual([]);
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await list()).res.status).toBe(401);
    expect((await one("600")).res.status).toBe(401);
  });

  it("gives a member nothing that names a service, a path or a profile", async () => {
    signIn("user", { library: "read", requests: "read" });
    for (const body of [(await list()).body, (await one("600")).body]) {
      const text = JSON.stringify(body);
      expect(text).toContain("/api/artwork?");
      expect(text).not.toMatch(/radarr|overseerr|\/data\/|qualityProfile|secret-key/i);
    }
  });
});

describe("one film series", () => {
  it("lists every movie by year, with quality when here and Seerr's state when not", async () => {
    const { body } = await one("600");
    expect(body).toMatchObject({ name: "Gappy", overview: "Three of them.", here: 1, total: 3 });
    expect(body.movies.map((m) => [m.title, m.here, m.resolution, m.state])).toEqual([
      ["Delta", true, "2160p", undefined],
      ["Eps", false, undefined, "pending"],
      ["Zeta", false, undefined, null],
    ]);
  });

  it("shows the missing ones without state when Seerr fails or isn't set up", async () => {
    fail = (u) => u.host === "overseerr.lan";
    const first = await one("600");
    expect(first.res.status).toBe(200);
    let { body } = first;
    expect(body.movies.every((m) => !("state" in m))).toBe(true);
    services(["radarr"]);
    asked.length = 0;
    ({ body } = await one("600"));
    expect(body.movies).toHaveLength(3);
    expect(body.movies.every((m) => !("state" in m))).toBe(true);
    expect(asked.some((a) => a.startsWith("overseerr"))).toBe(false);
  });

  it("asks Seerr nothing for someone without requests read", async () => {
    signIn("user", { library: "read" });
    const { body } = await one("600");
    expect(body.movies.every((m) => !("state" in m))).toBe(true);
    expect(asked.some((a) => a.startsWith("overseerr"))).toBe(false);
  });

  it("reads Seerr again once a request was made", async () => {
    await one("600");
    await one("600");
    const reads = () => asked.filter((a) => a === "overseerr/api/v1/collection/600").length;
    expect(reads()).toBe(1);
    bustBrowseLists();
    await one("600");
    expect(reads()).toBe(2);
  });

  it("is not there for one that doesn't count, or a wrong id", async () => {
    for (const id of ["700", "800", "999", "nope"]) expect((await one(id)).res.status).toBe(404);
  });
});

describe("a movie's collection", () => {
  it("is named only when it has a page", async () => {
    expect((await getMovieTitle(21))?.collection).toEqual({ tmdbId: 600, name: "Gappy" });
    expect((await getMovieTitle(31))?.collection).toBeUndefined();
  });
});
