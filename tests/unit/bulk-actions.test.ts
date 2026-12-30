// Changing several titles: the real action against a stubbed fetch.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn() }));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(),
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `http://${id}.lan`, apiKey: "secret-key", insecureTls: false })),
  getServiceSecret: vi.fn(),
  getDeploymentSetting: vi.fn(async () => null),
}));

import { bulkUpdate } from "@/app/(portal)/library/actions";
import { getSessionUser } from "@/lib/session";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { cached, clearTtlCache } from "@/lib/integrations/clients/cache";
import { libraryKey } from "@/lib/media/libraryCache";
import { titleCacheKeys } from "@/lib/media/title";
import type { BulkRequest } from "@/lib/media/bulkTypes";

const signIn = (role: "admin" | "user", levels: Partial<SectionLevels>) =>
  vi.mocked(getSessionUser).mockResolvedValue({ id: "u1", name: "Bo", role, groups: [], levels: { ...NO_LEVELS, ...levels } } as never);
const rows = () => db.select().from(schema.actionLog);

// The numbers overlap on purpose: TMDB id 7 = TVDB id 7 = a record id in both services.
const MOVIES = [{ id: 3, tmdbId: 7, title: "Film" }, { id: 7, tmdbId: 100, title: "Other Film" }];
const SERIES = [{ id: 4, tvdbId: 7, title: "Show" }, { id: 7, tvdbId: 3, title: "Other Show" }];
const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, tmdbId: 1000 + i, tvdbId: 1000 + i, title: `T${i}` }));

let movies: unknown[] = MOVIES;
let series: unknown[] = SERIES;
let fail: (host: string, path: string, method: string, body: { seriesId?: number }) => Response | "timeout" | undefined = () => undefined;
const sent: { host: string; method: string; path: string; body: unknown }[] = [];

const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
  const url = new URL(input);
  const host = url.hostname.replace(".lan", "");
  const method = init?.method ?? "GET";
  const body = init?.body ? JSON.parse(init.body as string) : undefined;
  if (method !== "GET") sent.push({ host, method, path: url.pathname, body });
  const failed = fail(host, url.pathname, method, body);
  if (failed === "timeout") throw new Error("This operation was aborted");
  if (failed) return failed;
  if (url.pathname === "/api/v3/movie") return Response.json(movies);
  if (url.pathname === "/api/v3/series") return Response.json(series);
  if (url.pathname === "/api/v3/qualityprofile") return Response.json(host === "radarr" ? [{ id: 1 }, { id: 2 }] : [{ id: 5 }]);
  if (url.pathname === "/api/v3/command") return Response.json({ id: sent.length });
  return new Response(null, { status: 202 });
});

const run = (over: Partial<BulkRequest>) => bulkUpdate({ movies: [], series: [], change: { action: "monitor" }, ...over });
const down = (who: string) => (host: string) => (host === who ? new Response(null, { status: 503 }) : undefined);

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
  signIn("admin", ADMIN_LEVELS);
  movies = MOVIES;
  series = SERIES;
  fail = () => undefined;
  sent.length = 0;
  clearTtlCache();
  await db.delete(schema.actionLog);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("bulkUpdate", () => {
  it("sends movies only to Radarr and series only to Sonarr, also where the numbers overlap", async () => {
    const result = await run({ movies: [7, 100], series: [7], change: { action: "unmonitor" } });
    expect(result).toEqual({ ok: true, lines: ["2 movies changed.", "1 series changed."], undone: { movies: [], series: [] } });
    expect(sent).toEqual(
      expect.arrayContaining([
        { host: "radarr", method: "PUT", path: "/api/v3/movie/editor", body: { movieIds: [3, 7], monitored: false } },
        { host: "sonarr", method: "PUT", path: "/api/v3/series/editor", body: { seriesIds: [4], monitored: false } },
      ]),
    );
    expect(sent).toHaveLength(2);
    expect(await rows()).toMatchObject(
      expect.arrayContaining([
        expect.objectContaining({ action: "Stop monitoring", serviceId: "radarr", target: "2 movies: Film, Other Film", ok: true }),
        expect.objectContaining({ action: "Stop monitoring", serviceId: "sonarr", target: "1 series: Show", ok: true }),
      ]),
    );
  });

  it("changes a profile that the service has, and no other", async () => {
    expect(await run({ series: [3], change: { action: "profile", profileId: 5 } })).toMatchObject({ ok: true });
    expect(sent).toEqual([{ host: "sonarr", method: "PUT", path: "/api/v3/series/editor", body: { seriesIds: [7], qualityProfileId: 5 } }]);
    sent.length = 0;
    expect(await run({ movies: [7], change: { action: "profile", profileId: 5 } })).toEqual({ ok: false, message: "That quality profile isn't there any more." });
    expect(await run({ movies: [7], series: [3], change: { action: "profile", profileId: 1 } })).toMatchObject({
      ok: false,
      message: expect.stringContaining("not both"),
    });
    expect(sent).toEqual([]);
  });

  it("reports titles that are gone and leaves them undone", async () => {
    const result = await run({ movies: [7, 999], series: [888] });
    expect(result).toEqual({
      ok: true,
      lines: ["1 movie changed.", "1 movie is no longer in the library.", "1 series is no longer in the library."],
      undone: { movies: [999], series: [888] },
    });
    expect(sent.map((s) => s.host)).toEqual(["radarr"]);
  });

  it("changes the movies when Sonarr doesn't respond, and says so", async () => {
    fail = down("sonarr");
    const result = await run({ movies: [7], series: [7, 3] });
    expect(result).toMatchObject({ ok: true, undone: { movies: [], series: [7, 3] } });
    expect((result as { lines: string[] }).lines[0]).toBe("1 movie changed.");
    expect((result as { lines: string[] }).lines[1]).toMatch(/^Sonarr didn't respond, so 2 series are unchanged\. /);
  });

  it("keeps the upstream's reason and a hidden service's name from others", async () => {
    signIn("user", { library: "write" });
    vi.mocked(getServiceAccess).mockResolvedValue((s: { id: string }) => s.id !== "sonarr");
    fail = down("sonarr");
    const result = await run({ series: [7] });
    expect((result as { lines: string[] }).lines).toEqual(["The series service didn't respond, so 1 series is unchanged."]);
  });

  it("says that a refused change left titles unchanged, but that after a timeout nobody knows", async () => {
    fail = (host, path) => (path.endsWith("/editor") ? (host === "radarr" ? "timeout" : new Response(null, { status: 400 })) : undefined);
    const result = (await run({ movies: [7], series: [7] })) as { lines: string[]; undone: unknown };
    expect(result.lines[0]).toMatch(/^Radarr didn't answer, so it's unknown whether 1 movie changed\./);
    expect(result.lines[1]).toMatch(/^Sonarr refused the change, so 1 series is unchanged\./);
    expect(result.undone).toEqual({ movies: [7], series: [7] });
    expect((await rows()).map((r) => r.ok)).toEqual([false, false]);
  });

  it("forgets the library index and the changed titles' pages", async () => {
    const read = vi.fn(async () => 1);
    const keys = [`${libraryKey("radarr")}index`, `${libraryKey("sonarr")}index`, titleCacheKeys("movie", 7).library, titleCacheKeys("series", 7).library];
    for (const k of keys) await cached(k, 60_000, read);
    await run({ movies: [7], series: [7] });
    for (const k of keys) await cached(k, 60_000, read);
    expect(read).toHaveBeenCalledTimes(8);
  });

  it("searches movies with one command, and series one by one with one log entry", async () => {
    await run({ movies: [7, 100], series: [7, 3], change: { action: "search" } });
    expect(sent.map((s) => [s.host, s.body])).toEqual(
      expect.arrayContaining([
        ["radarr", { name: "MoviesSearch", movieIds: [3, 7] }],
        ["sonarr", { name: "SeriesSearch", seriesId: 4 }],
        ["sonarr", { name: "SeriesSearch", seriesId: 7 }],
      ]),
    );
    expect(sent).toHaveLength(3);
    expect((await rows()).filter((r) => r.serviceId === "sonarr")).toHaveLength(1);
  });

  it("reports the series searches that failed", async () => {
    fail = (_h, _p, _m, body) => (body?.seriesId === 7 ? new Response(null, { status: 500 }) : undefined);
    const result = (await run({ series: [7, 3], change: { action: "search" } })) as { lines: string[]; undone: unknown };
    expect(result.lines[0]).toBe("Searching for 1 series.");
    expect(result.lines[1]).toMatch(/^Sonarr couldn't search 1 series\./);
    expect(result.undone).toEqual({ movies: [], series: [3] });
    expect(await rows()).toMatchObject([{ ok: false, error: expect.stringContaining("Other Show") }]);
  });

  it("stops sending searches after several failures in a row", async () => {
    series = many(30);
    fail = (_h, path) => (path === "/api/v3/command" ? "timeout" : undefined);
    const result = (await run({ series: many(30).map((s) => s.tvdbId), change: { action: "search", confirmed: true } })) as { undone: { series: number[] } };
    expect(result.undone.series).toHaveLength(30);
    expect(sent.length).toBeLessThan(10);
  });

  it("asks before searching more than 20 titles", async () => {
    movies = many(21);
    const ids = many(21).map((m) => m.tmdbId);
    expect(await run({ movies: ids, change: { action: "search" } })).toEqual({ ok: false, confirm: true, message: "Search for 21 titles?" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await run({ movies: ids, change: { action: "search", confirmed: true } })).toMatchObject({ ok: true });
    expect(sent).toHaveLength(1);
    sent.length = 0;
    expect(await run({ movies: ids.slice(0, 20), change: { action: "search" } })).toMatchObject({ ok: true });
  });

  it("takes 500 titles of both kinds together and no more", async () => {
    movies = many(300);
    series = many(300);
    const ids = many(300).map((m) => m.tmdbId);
    expect(await run({ movies: ids, series: ids.slice(0, 201) })).toEqual({ ok: false, message: "At most 500 titles can be changed at once." });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await run({ movies: ids, series: ids.slice(0, 200) })).toMatchObject({ ok: true, lines: ["300 movies changed.", "200 series changed."] });
  });

  it.each([
    null,
    { movies: [], series: [], change: { action: "monitor" } },
    { movies: [1, 1], series: [], change: { action: "monitor" } },
    { movies: [1.5], series: [], change: { action: "monitor" } },
    { movies: ["1"], series: [], change: { action: "monitor" } },
    { movies: [-1], series: [], change: { action: "monitor" } },
    { movies: [1], change: { action: "monitor" } },
    { movies: [1], series: [], change: { action: "delete" } },
    { movies: [1], series: [], change: { action: "profile", profileId: 0 } },
  ])("refuses %j", async (request) => {
    expect(await bulkUpdate(request as never)).toEqual({ ok: false, message: "That can't be changed." });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a person with only library read", async () => {
    signIn("user", { library: "read" });
    expect(await run({ movies: [7] })).toEqual({ ok: false, message: "You may not change the library." });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says that a service without its API key isn't set up", async () => {
    vi.mocked(getServiceSecret).mockImplementation(async (id: string) => (id === "sonarr" ? null : "secret-key"));
    expect(await run({ series: [7] })).toEqual({
      ok: true,
      lines: ["Sonarr isn't set up, so nothing was sent for 1 series."],
      undone: { movies: [], series: [7] },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends nothing to a service that is switched off", async () => {
    vi.mocked(getServiceConfigs).mockResolvedValue([{ id: "radarr", name: "Radarr", host: "r", cat: "arr", active: true }] as never);
    expect(await run({ series: [7] })).toMatchObject({ ok: true, undone: { series: [7] } });
    expect(sent).toEqual([]);
  });
});
