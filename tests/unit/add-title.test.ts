// Adding a title: the real action and route handler against a stubbed fetch.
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

import { addTitle } from "@/app/(portal)/library/actions";
import { GET } from "@/app/api/media/add-options/route";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { cached, clearTtlCache } from "@/lib/integrations/clients/cache";
import { titleCacheKeys } from "@/lib/media/title";
import type { AddRequest } from "@/lib/media/addTypes";

const signIn = (role: "admin" | "user", levels: Partial<SectionLevels>) =>
  vi.mocked(getSessionUser).mockResolvedValue({ id: "u1", name: "Bo", role, groups: [], levels: { ...NO_LEVELS, ...levels } } as never);
const rows = () => db.select().from(schema.actionLog);

const movie: AddRequest = { kind: "movie", id: 100, profileId: 4, folderId: 2, search: true };
const series: AddRequest = { kind: "series", id: 900, profileId: 4, folderId: 2, search: false, monitor: "future" };
const movieLookup = { title: "Film", tmdbId: 100, titleSlug: "film-100", images: [] };
const seriesLookup = { title: "Harbour", tvdbId: 900, seasons: [{ seasonNumber: 1 }] };

let existing: unknown[] = [];
let list: unknown[] = [];
let fail: (url: URL, method: string) => Response | undefined = () => undefined;
const sent: { method: string; path: string; body: unknown }[] = [];

const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
  const url = new URL(input);
  const method = init?.method ?? "GET";
  const body = init?.body ? JSON.parse(init.body as string) : undefined;
  if (method !== "GET") sent.push({ method, path: url.pathname, body });
  const failed = fail(url, method);
  if (failed) return failed;
  const p = url.pathname;
  if (method === "POST") return Response.json({ ...body, id: 7 }, { status: 201 });
  if (p === "/api/v3/qualityprofile") return Response.json([{ id: 1, name: "HD" }, { id: 4, name: "Ultra" }]);
  if (p === "/api/v3/rootfolder") {
    return Response.json([
      { id: 1, path: "/data/a", freeSpace: 100, accessible: true },
      { id: 2, path: "/data/b/", freeSpace: 200, accessible: true },
      { id: 3, path: "/data/gone", accessible: false },
    ]);
  }
  if (p === "/api/v3/movie/lookup/tmdb") return Response.json(movieLookup);
  if (p === "/api/v3/series/lookup") return Response.json([{ tvdbId: 1, title: "Other" }, seriesLookup]);
  if (p === "/api/v3/movie" || p === "/api/v3/series") return Response.json(url.search ? existing : list);
  return new Response(null, { status: 404 });
});

const options = async (kind: string) => {
  const res = await GET(new NextRequest(`http://app/api/media/add-options?kind=${kind}`));
  return { code: res.status, body: await res.json() };
};

beforeAll(async () => {
  await ensureDb();
});
beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.mocked(getServiceConfigs).mockResolvedValue([
    { id: "radarr", name: "Radarr", host: "radarr.lan", cat: "arr", active: true },
    { id: "sonarr", name: "Sonarr", host: "sonarr.lan", cat: "arr", active: true },
  ] as never);
  vi.mocked(getServiceSecret).mockResolvedValue("secret-key");
  vi.mocked(getServiceAccess).mockResolvedValue(() => true);
  vi.mocked(auth as unknown as () => Promise<unknown>).mockResolvedValue({ user: { id: "u1" } });
  signIn("admin", ADMIN_LEVELS);
  existing = [];
  list = [];
  fail = () => undefined;
  sent.length = 0;
  clearTtlCache();
  await db.delete(schema.actionLog);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("addTitle", () => {
  it("adds a movie with the looked-up record and the choices, and records it", async () => {
    expect(await addTitle(movie)).toEqual({ ok: true });
    expect(sent).toEqual([
      {
        method: "POST",
        path: "/api/v3/movie",
        body: {
          ...movieLookup,
          qualityProfileId: 4,
          rootFolderPath: "/data/b/",
          monitored: true,
          minimumAvailability: "released",
          addOptions: { searchForMovie: true },
        },
      },
    ]);
    expect(await rows()).toMatchObject([{ action: "Add", serviceId: "radarr", target: "Film", ok: true }]);
  });

  it("adds a series with what to monitor", async () => {
    expect(await addTitle(series)).toEqual({ ok: true });
    expect(sent).toEqual([
      {
        method: "POST",
        path: "/api/v3/series",
        body: {
          ...seriesLookup,
          qualityProfileId: 4,
          rootFolderPath: "/data/b/",
          monitored: true,
          seasonFolder: true,
          addOptions: { monitor: "future", searchForMissingEpisodes: false },
        },
      },
    ]);
  });

  it("takes nothing else from the browser", async () => {
    expect(await addTitle({ ...movie, rootFolderPath: "/etc", title: "Mine" } as never)).toEqual({ ok: true });
    expect(sent[0].body).toMatchObject({ title: "Film", rootFolderPath: "/data/b/" });
  });

  it.each([
    null,
    { ...movie, id: "100" },
    { ...movie, search: "yes" },
    { ...movie, folderId: 0 },
    { ...series, monitor: "none" },
    { ...movie, kind: "show" },
  ])("refuses %j", async (request) => {
    expect((await addTitle(request as never)).ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says when the title is already there, and adds nothing", async () => {
    existing = [{ id: 7, tmdbId: 100, title: "Film" }];
    expect(await addTitle(movie)).toEqual({ ok: false, message: "Film is already in the library." });
    existing = [{ id: 5, tvdbId: 900, title: "Harbour" }];
    expect(await addTitle(series)).toEqual({ ok: false, message: "Harbour is already in the library." });
    expect(sent).toEqual([]);
  });

  it("checks that the profile and the folder exist and can be written", async () => {
    expect(await addTitle({ ...movie, profileId: 9 })).toEqual({ ok: false, message: "That quality profile is no longer there." });
    expect(await addTitle({ ...movie, folderId: 9 })).toEqual({ ok: false, message: "That folder is no longer there." });
    expect(await addTitle({ ...movie, folderId: 3 })).toEqual({ ok: false, message: "That folder is no longer there." });
    expect(sent).toEqual([]);
  });

  it("adds nothing for a title the lookup doesn't know, or a service that is off", async () => {
    fail = (u) => (u.pathname.endsWith("lookup/tmdb") ? Response.json({ message: "NotFound" }, { status: 404 }) : undefined);
    expect(await addTitle(movie)).toEqual({ ok: false, message: "That title couldn’t be found." });
    expect(await addTitle({ ...series, id: 901 })).toEqual({ ok: false, message: "That title couldn’t be found." });
    vi.mocked(getServiceSecret).mockResolvedValue(null);
    expect((await addTitle(movie)).ok).toBe(false);
    expect(sent).toEqual([]);
  });

  it("gives an admin the upstream's validation message, others plain words, and records both", async () => {
    fail = (_u, method) =>
      method === "POST" ? Response.json([{ errorMessage: "Root folder is not writable" }], { status: 400 }) : undefined;
    expect(await addTitle(movie)).toEqual({ ok: false, message: "That couldn't be added. Root folder is not writable" });
    signIn("user", { library: "write" });
    expect(await addTitle(movie)).toEqual({ ok: false, message: "That couldn't be added. Please try again." });
    expect(await rows()).toMatchObject([{ ok: false }, { ok: false }]);
  });

  it("forgets what was kept about the title, also after a failure", async () => {
    const read = vi.fn(async () => 1);
    const keys = [titleCacheKeys("series", 900).library, titleCacheKeys("series", 900).lookup, "title:seriesids:sonarr", "calendar:sonarr", "add:usage:sonarr"];
    const warm = async () => {
      for (const k of keys) await cached(k, 60_000, read);
    };
    await warm();
    await addTitle(series);
    await warm();
    fail = (_u, method) => (method === "POST" ? new Response(null, { status: 500 }) : undefined);
    await addTitle(series);
    await warm();
    expect(read).toHaveBeenCalledTimes(keys.length * 3);
  });

  it("is refused with only library read", async () => {
    signIn("user", { library: "read" });
    expect(await addTitle(movie)).toEqual({ ok: false, message: "You may not change the library." });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await rows()).toEqual([]);
  });
});

describe("GET /api/media/add-options", () => {
  it("lists profiles and writable folders, preselecting what the titles use most", async () => {
    list = [
      { qualityProfileId: 4, rootFolderPath: "/data/b" },
      { qualityProfileId: 4, path: "/data/b/Film" },
      { qualityProfileId: 1, path: "/data/a/Film" },
    ];
    expect(await options("movie")).toEqual({
      code: 200,
      body: {
        profiles: [{ id: 1, name: "HD" }, { id: 4, name: "Ultra" }],
        folders: [{ id: 1, label: "/data/a", freeBytes: 100 }, { id: 2, label: "/data/b/", freeBytes: 200 }],
        profileId: 4,
        folderId: 2,
      },
    });
  });

  it("preselects the first of each when the titles can't be read", async () => {
    fail = (u) => (u.pathname === "/api/v3/series" ? new Response(null, { status: 500 }) : undefined);
    expect((await options("series")).body).toMatchObject({ profileId: 1, folderId: 1 });
  });

  it("doesn't name a hidden service in a folder", async () => {
    signIn("user", { library: "write" });
    vi.mocked(getServiceAccess).mockResolvedValue((s) => s.id !== "radarr");
    fail = (u) => (u.pathname === "/api/v3/rootfolder" ? Response.json([{ id: 1, path: "/data/radarr/movies" }]) : undefined);
    expect((await options("movie")).body.folders).toEqual([{ id: 1, label: "Folder 1" }]);
  });

  it("answers only people with library write, a known kind, and 502 when the service is down", async () => {
    signIn("user", { library: "read" });
    expect((await options("movie")).code).toBe(403);
    signIn("admin", ADMIN_LEVELS);
    expect((await options("album")).code).toBe(400);
    fail = () => new Response(null, { status: 500 });
    expect(await options("movie")).toEqual({ code: 502, body: { error: "unavailable" } });
    vi.mocked(auth as unknown as () => Promise<unknown>).mockResolvedValue(null);
    expect((await options("movie")).code).toBe(401);
  });
});
