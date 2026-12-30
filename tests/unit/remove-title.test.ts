// Removing a title: the real action and route handler against a stubbed fetch.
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

import { removeTitle } from "@/app/(portal)/library/actions";
import { GET } from "@/app/api/media/remove-info/route";
import { recycleBinPath } from "@/lib/media/recycleBin";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { cached, clearTtlCache } from "@/lib/integrations/clients/cache";
import { titleCacheKeys } from "@/lib/media/title";
import type { RemoveRequest } from "@/lib/media/removeTypes";

const signIn = (role: "admin" | "user", levels: Partial<SectionLevels>) =>
  vi.mocked(getSessionUser).mockResolvedValue({ id: "u1", name: "Bo", role, groups: [], levels: { ...NO_LEVELS, ...levels } } as never);
const rows = () => db.select().from(schema.actionLog);

const request: RemoveRequest = { kind: "movie", externalId: 100, deleteFiles: false, exclude: false };
const series: RemoveRequest = { kind: "series", externalId: 900, deleteFiles: false, exclude: false };

interface Rec { id: number; tmdbId?: number; tvdbId?: number; title: string; path: string; sizeOnDisk?: number; statistics?: { sizeOnDisk: number } }
let movies: Rec[];
let shows: Rec[];
let bin: unknown;
let media: Record<string, unknown>;
let fail: (url: URL, method: string) => Response | Error | undefined;
const sent: string[] = [];

const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
  const url = new URL(input);
  const method = init?.method ?? "GET";
  if (method !== "GET") sent.push(`${method} ${url.host}${url.pathname}${url.search}`);
  const failed = fail(url, method);
  if (failed instanceof Error) throw failed;
  if (failed) return failed;
  const p = url.pathname;
  const list = url.host.startsWith("radarr") ? movies : shows;
  const one = /^\/api\/v3\/(movie|series)\/(\d+)$/.exec(p);
  if (one) {
    const found = list.find((r) => r.id === Number(one[2]));
    if (method === "DELETE") list.splice(list.indexOf(found!), 1);
    return found ? Response.json(method === "DELETE" ? {} : found) : new Response(null, { status: 404 });
  }
  if (p === "/api/v3/movie") return Response.json(list.filter((r) => r.tmdbId === Number(url.searchParams.get("tmdbId"))));
  if (p === "/api/v3/series") return Response.json(list.filter((r) => r.tvdbId === Number(url.searchParams.get("tvdbId"))));
  if (p === "/api/v3/config/mediamanagement") return Response.json({ recycleBin: bin });
  if (p === "/api/v3/queue") return Response.json({ records: [{ id: 1, movie: { tmdbId: 100 }, downloadId: "d" }], totalRecords: 1 });
  if (p.startsWith("/api/v1/media/")) return new Response(null, { status: 204 });
  if (p.startsWith("/api/v1/")) return Response.json(media);
  return new Response(null, { status: 404 });
});

const info = async (query: string) => {
  const res = await GET(new NextRequest(`http://app/api/media/remove-info?${query}`));
  return { code: res.status, body: await res.json() };
};
const deletes = () => sent.filter((s) => s.startsWith("DELETE"));

beforeAll(async () => {
  await ensureDb();
});
beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.mocked(getServiceConfigs).mockResolvedValue(
    ["radarr", "sonarr", "overseerr"].map((id) => ({ id, name: id, host: `${id}.lan`, cat: "arr", active: true })) as never,
  );
  vi.mocked(getServiceSecret).mockResolvedValue("secret-key");
  vi.mocked(getServiceAccess).mockResolvedValue(() => true);
  vi.mocked(auth as unknown as () => Promise<unknown>).mockResolvedValue({ user: { id: "u1" } });
  signIn("admin", ADMIN_LEVELS);
  movies = [
    { id: 7, tmdbId: 100, title: "Film", path: "/data/movies/Film", sizeOnDisk: 5000 },
    { id: 8, tmdbId: 200, title: "Other", path: "/data/movies/Other", sizeOnDisk: 1 },
  ];
  shows = [{ id: 3, tvdbId: 900, tmdbId: 55, title: "Harbour", path: "/data/tv/Harbour", statistics: { sizeOnDisk: 900 } }];
  bin = "";
  media = { mediaInfo: { id: 41 } };
  fail = () => undefined;
  sent.length = 0;
  clearTtlCache();
  await db.delete(schema.actionLog);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("removeTitle", () => {
  it("removes a movie but keeps its files, with Radarr's parameter name, and records that", async () => {
    expect(await removeTitle(request)).toEqual({ ok: true });
    expect(sent).toEqual(["DELETE radarr.lan/api/v3/movie/7?deleteFiles=false&addImportExclusion=false"]);
    expect(await rows()).toMatchObject([{ action: "Remove, keep files", serviceId: "radarr", target: "Film", ok: true }]);
  });

  it("uses Sonarr's parameter name for a series", async () => {
    expect(await removeTitle({ ...series, exclude: true })).toEqual({ ok: true });
    expect(sent).toEqual(["DELETE sonarr.lan/api/v3/series/3?deleteFiles=false&addImportListExclusion=true"]);
  });

  it.each(["true", 1, undefined, {}])("keeps the files and excludes nothing for %j", async (value) => {
    await removeTitle({ ...request, deleteFiles: value as never, exclude: value as never });
    expect(sent).toEqual(["DELETE radarr.lan/api/v3/movie/7?deleteFiles=false&addImportExclusion=false"]);
  });

  it("deletes the files when chosen, then Overseerr's entry", async () => {
    expect(await removeTitle({ ...request, deleteFiles: true })).toEqual({ ok: true });
    expect(deletes()).toEqual([
      "DELETE radarr.lan/api/v3/movie/7?deleteFiles=true&addImportExclusion=false",
      "DELETE overseerr.lan/api/v1/media/41",
    ]);
    expect((await rows()).map((r) => r.action)).toEqual(["Remove and delete files", "Clear media entry"]);
  });

  it("finds a series' Overseerr entry by the TMDB id Sonarr has", async () => {
    await removeTitle({ ...series, deleteFiles: true });
    expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith("/api/v1/tv/55"))).toBe(true);
    expect(deletes()[1]).toBe("DELETE overseerr.lan/api/v1/media/41");
  });

  it("leaves an Overseerr entry that belongs to another show, and says so", async () => {
    media = { mediaInfo: { id: 41, tvdbId: 901 } };
    const result = await removeTitle({ ...series, deleteFiles: true });
    expect(result).toMatchObject({ ok: true, warning: expect.stringContaining("still lists it") });
    expect(deletes()).toHaveLength(1);
  });

  it.each([
    ["no entry", () => Response.json({})],
    ["an unknown title", () => new Response(null, { status: 404 })],
  ])("is no failure when Overseerr has %s", async (_name, answer) => {
    fail = (url) => (url.pathname.startsWith("/api/v1/") ? answer() : undefined);
    expect(await removeTitle({ ...request, deleteFiles: true })).toEqual({ ok: true });
    expect(deletes()).toHaveLength(1);
  });

  it("still counts the removal when Overseerr fails, and says so", async () => {
    fail = (url) => (url.pathname.startsWith("/api/v1/media/") ? Response.json({ message: "boom" }, { status: 500 }) : undefined);
    const result = await removeTitle({ ...request, deleteFiles: true });
    expect(result).toEqual({ ok: true, warning: expect.stringContaining("still lists it") });
    expect(movies.map((m) => m.title)).toEqual(["Other"]);
    expect(await rows()).toMatchObject([{ action: "Remove and delete files", ok: true }, { action: "Clear media entry", ok: false }]);
  });

  it("does not ask Overseerr when the files are kept", async () => {
    await removeTitle(request);
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("overseerr"))).toBe(false);
  });

  it("removes the same title when the record ids have moved", async () => {
    expect((await info("kind=movie&id=100")).body.folder).toBe("/data/movies/Film");
    movies = [
      { id: 7, tmdbId: 200, title: "Other", path: "/o" },
      { id: 9, tmdbId: 100, title: "Film", path: "/f" },
    ];
    await removeTitle({ ...request, deleteFiles: true, id: 7, path: "/o" } as never);
    expect(deletes()[0]).toBe("DELETE radarr.lan/api/v3/movie/9?deleteFiles=true&addImportExclusion=false");
    expect(movies.map((m) => m.title)).toEqual(["Other"]);
  });

  it("sends nothing when the record read by id turns out to be another title", async () => {
    fail = (url, method) => (method === "GET" && url.pathname === "/api/v3/movie/7" ? Response.json({ id: 7, tmdbId: 200 }) : undefined);
    expect(await removeTitle(request)).toMatchObject({ ok: false });
    expect(sent).toEqual([]);
  });

  it.each([
    ["a 404", () => new Response(null, { status: 404 })],
    ["an empty answer", () => new Response("")],
  ])("says it is gone when reading the record by id gives %s", async (_name, answer) => {
    fail = (url, method) => (method === "GET" && url.pathname === "/api/v3/movie/7" ? answer() : undefined);
    expect(await removeTitle(request)).toEqual({ ok: false, message: "This title is no longer in the library." });
    expect(sent).toEqual([]);
  });

  it("says so when the title is already gone", async () => {
    movies = [];
    expect(await removeTitle(request)).toEqual({ ok: false, message: "This title is no longer in the library." });
    expect(sent).toEqual([]);
  });

  it.each([
    ["only library read", { library: "read" } as const],
    ["no library level", {}],
  ])("refuses a person with %s", async (_name, levels) => {
    signIn("user", levels);
    expect(await removeTitle({ ...request, deleteFiles: true })).toEqual({ ok: false, message: "You may not change the library." });
    expect((await info("kind=movie&id=100")).code).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([null, {}, { kind: "movie" }, { kind: "show", externalId: 1 }, { kind: "movie", externalId: -1 }, { kind: "movie", externalId: "100" }])(
    "rejects %j",
    async (value) => {
      expect(await removeTitle(value as never)).toMatchObject({ ok: false });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("gives an admin the upstream's reason and records the failure", async () => {
    fail = (_u, method) => (method === "DELETE" ? Response.json({ message: "files are locked" }, { status: 500 }) : undefined);
    expect(await removeTitle(request)).toEqual({ ok: false, message: "That couldn't be removed. files are locked" });
    expect(await rows()).toMatchObject([{ ok: false }]);
  });

  it("gives anyone else plain words", async () => {
    signIn("user", { library: "write" });
    fail = (_u, method) => (method === "DELETE" ? Response.json({ message: "files are locked" }, { status: 500 }) : undefined);
    expect(await removeTitle(request)).toEqual({ ok: false, message: "That couldn't be removed. Please try again." });
  });

  it("reads again after a timeout: gone means removed, with a note about the files", async () => {
    fail = (_u, method) => {
      if (method !== "DELETE") return undefined;
      movies.shift();
      return new Error("This operation was aborted");
    };
    expect(await removeTitle({ ...request, deleteFiles: true })).toMatchObject({ ok: true, warning: expect.stringContaining("may still be") });
    expect(await rows()).toMatchObject([{ action: "Remove and delete files", ok: true }, { action: "Clear media entry" }]);
  });

  it("is simply done when the title is gone after a failed call that kept the files", async () => {
    fail = (_u, method) => {
      if (method !== "DELETE") return undefined;
      movies.shift();
      return new Error("socket hang up");
    };
    expect(await removeTitle(request)).toEqual({ ok: true });
  });

  it("does not claim nothing happened after a timeout with the title still listed", async () => {
    fail = (_u, method) => (method === "DELETE" ? new Error("aborted") : undefined);
    expect(await removeTitle({ ...request, deleteFiles: true })).toMatchObject({ ok: false, message: expect.stringContaining("may still be running") });
    expect(deletes()).toHaveLength(1);
  });

  it("says when it can't be checked either", async () => {
    let down = false;
    fail = (_u, method) => {
      if (method === "DELETE") down = true;
      return down ? new Error("unreachable") : undefined;
    };
    expect(await removeTitle(request)).toMatchObject({ ok: false, message: expect.stringContaining("can’t be checked") });
  });

  it("forgets what was cached about the title", async () => {
    const keys = [...Object.values(titleCacheKeys("series", 900)), "add:usage:sonarr", "title:seriesids:sonarr", "library:sonarr:x"];
    for (const key of keys) await cached(key, 60_000, async () => "old");
    await removeTitle(series);
    for (const key of keys) expect(await cached(key, 60_000, async () => "new")).toBe("new");
  });
});

describe("the recycle bin setting", () => {
  it("gives the folder, none, or nothing when it can't be read", async () => {
    bin = " /data/bin ";
    expect(await recycleBinPath("radarr")).toBe("/data/bin");
    bin = "";
    expect(await recycleBinPath("radarr")).toBe("");
    fail = () => new Response(null, { status: 500 });
    expect(await recycleBinPath("sonarr")).toBeNull();
    // Nothing of the folder reaches the log.
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain("/data");
  });
});

describe("remove-info", () => {
  it("gives folder, size, recycle bin and queue", async () => {
    expect(await info("kind=movie&id=100")).toEqual({
      code: 200,
      body: { folder: "/data/movies/Film", sizeBytes: 5000, recycleBin: false, downloading: true },
    });
    bin = "/data/bin";
    expect((await info("kind=series&id=900")).body).toMatchObject({ sizeBytes: 900, recycleBin: true });
  });

  it("never claims a recycle bin it couldn't read", async () => {
    fail = (url) => (url.pathname.endsWith("mediamanagement") ? new Response(null, { status: 500 }) : undefined);
    expect((await info("kind=movie&id=100")).body.recycleBin).toBeNull();
    fail = () => undefined;
    bin = undefined;
    expect((await info("kind=movie&id=100")).body.recycleBin).toBeNull();
  });

  it("leaves out a folder that names a service the person may not see", async () => {
    signIn("user", { library: "write" });
    movies[0].path = "/data/radarr/Film";
    vi.mocked(getServiceAccess).mockResolvedValue((s: { id: string }) => s.id !== "radarr");
    const { body } = await info("kind=movie&id=100");
    expect(body.sizeBytes).toBe(5000);
    expect(body.folder).toBeUndefined();
  });

  it("answers 401, 400, 404 and 502", async () => {
    expect((await info("kind=movie&id=0")).code).toBe(400);
    expect((await info("kind=movie&id=999")).code).toBe(404);
    fail = () => new Error("down");
    expect((await info("kind=movie&id=100")).code).toBe(502);
    vi.mocked(auth as unknown as () => Promise<unknown>).mockResolvedValue(null);
    expect((await info("kind=movie&id=100")).code).toBe(401);
  });
});
