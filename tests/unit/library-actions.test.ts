// Monitoring and searches: the real actions and the command route against a stubbed fetch.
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

import { setMonitored, startSearch } from "@/app/(portal)/library/actions";
import { GET } from "@/app/api/media/command/route";
import { sendMonitored } from "@/lib/media/monitoring";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { cached, clearTtlCache } from "@/lib/integrations/clients/cache";
import { titleCacheKeys } from "@/lib/media/title";
import type { MonitorTarget } from "@/lib/media/monitorTypes";

const signIn = (role: "admin" | "user", levels: Partial<SectionLevels>) =>
  vi.mocked(getSessionUser).mockResolvedValue({ id: "u1", name: "Bo", role, groups: [], levels: { ...NO_LEVELS, ...levels } } as never);
const admin = () => signIn("admin", ADMIN_LEVELS);
const rows = () => db.select().from(schema.actionLog);

const seriesResource = () => ({
  id: 5,
  tvdbId: 900,
  title: "Harbour",
  monitored: true,
  qualityProfileId: 2,
  path: "/data/tv/Harbour",
  tags: [3],
  seasons: [
    { seasonNumber: 1, monitored: true, statistics: { episodeFileCount: 8 } },
    { seasonNumber: 2, monitored: false, statistics: { episodeFileCount: 0 } },
    { seasonNumber: 3, monitored: false },
  ],
});

let held = seriesResource();
let queue: unknown[] = [];
let command: Record<string, unknown> = {};
let fail: (url: URL, method: string) => Response | undefined = () => undefined;
let nextCommand = 0;
const sent: { method: string; path: string; body: unknown }[] = [];

const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
  const url = new URL(input);
  const method = init?.method ?? "GET";
  const body = init?.body ? JSON.parse(init.body as string) : undefined;
  if (method !== "GET") sent.push({ method, path: url.pathname, body });
  const failed = fail(url, method);
  if (failed) return failed;
  const p = url.pathname;
  if (p === "/api/v3/movie") return Response.json([{ id: 7, tmdbId: 100, title: "Film" }]);
  if (p === "/api/v3/series") return Response.json([{ id: 5, tvdbId: 900, title: "Harbour" }]);
  if (p === "/api/v3/series/5") {
    if (method === "GET") return Response.json(held);
    await new Promise((r) => setTimeout(r, 5));
    held = body;
    return Response.json(body);
  }
  if (p === "/api/v3/episode") return Response.json([1, 2, 3].map((n) => ({ id: 50 + n, seasonNumber: 2, episodeNumber: n })));
  if (p === "/api/v3/queue") return Response.json({ totalRecords: queue.length, records: queue });
  if (p === "/api/v3/command" && method === "POST") return Response.json({ id: ++nextCommand, name: body.name });
  if (p.startsWith("/api/v3/command/")) return Response.json(command);
  return new Response(null, { status: 202 });
});

const poll = async (service: string, id: number | string) => {
  const res = await GET(new NextRequest(`http://app/api/media/command?service=${service}&id=${id}`));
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
  admin();
  held = seriesResource();
  queue = [];
  command = {};
  fail = () => undefined;
  sent.length = 0;
  clearTtlCache();
  await db.delete(schema.actionLog);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("sendMonitored", () => {
  it("changes monitoring without a session or a log entry, for server code", async () => {
    vi.mocked(getSessionUser).mockResolvedValue(null as never);
    await sendMonitored({ kind: "series", tvdbId: 900, season: 2, episodes: [3] }, { id: 5, title: "Harbour" }, true);
    expect(sent).toEqual([{ method: "PUT", path: "/api/v3/episode/monitor", body: { episodeIds: [53], monitored: true } }]);
    expect(await rows()).toEqual([]);
  });
});

describe("setMonitored", () => {
  it.each<[string, MonitorTarget, string, unknown, string]>([
    ["a movie", { kind: "movie", tmdbId: 100 }, "/api/v3/movie/editor", { movieIds: [7], monitored: false }, "Film"],
    ["a series", { kind: "series", tvdbId: 900 }, "/api/v3/series/editor", { seriesIds: [5], monitored: false }, "Harbour"],
    ["episodes", { kind: "series", tvdbId: 900, season: 2, episodes: [3, 1] }, "/api/v3/episode/monitor", { episodeIds: [53, 51], monitored: false }, "Harbour S02E03, S02E01"],
  ])("sends %s to its endpoint and logs it", async (_name, target, path, body, logged) => {
    expect(await setMonitored(target, false)).toEqual({ ok: true });
    expect(sent).toEqual([{ method: "PUT", path, body }]);
    expect(await rows()).toMatchObject([{ action: "Stop monitoring", target: logged, ok: true }]);
  });

  it("changes one season and keeps every other field of the series", async () => {
    expect(await setMonitored({ kind: "series", tvdbId: 900, season: 2 }, true)).toEqual({ ok: true });
    const want = seriesResource();
    want.seasons[1].monitored = true;
    expect(sent).toEqual([{ method: "PUT", path: "/api/v3/series/5", body: want }]);
  });

  it("does season changes of one series one after the other, so neither undoes the other", async () => {
    await Promise.all([
      setMonitored({ kind: "series", tvdbId: 900, season: 2 }, true),
      setMonitored({ kind: "series", tvdbId: 900, season: 3 }, true),
    ]);
    expect(held.seasons.map((s) => s.monitored)).toEqual([true, true, true]);
  });

  it("forgets what was kept about the title", async () => {
    const read = vi.fn(async () => 1);
    const keys = [titleCacheKeys("series", 900).library, "sonarr:seriesmeta:5", "calendar:sonarr"];
    for (const k of keys) await cached(k, 60_000, read);
    await setMonitored({ kind: "series", tvdbId: 900 }, true);
    for (const k of keys) await cached(k, 60_000, read);
    expect(read).toHaveBeenCalledTimes(6);
  });

  it("gives an admin the upstream's reason, others plain words", async () => {
    fail = (_u, method) => (method === "PUT" ? Response.json({ message: "Disk on fire at http://nas.lan/x?apikey=abc" }, { status: 500 }) : undefined);
    expect(await setMonitored({ kind: "movie", tmdbId: 100 }, true)).toEqual({ ok: false, message: "That couldn't be changed. Disk on fire at [url]" });
    signIn("user", { library: "write" });
    expect(await setMonitored({ kind: "movie", tmdbId: 100 }, true)).toEqual({ ok: false, message: "That couldn't be changed. Please try again." });
    expect(await rows()).toMatchObject([{ ok: false }, { ok: false }]);
  });

  it("sends nothing for a record that isn't the title, a season or episode that is gone, or a service that is off", async () => {
    expect(await setMonitored({ kind: "movie", tmdbId: 101 }, true)).toEqual({ ok: false, message: "This title is no longer in the library." });
    expect(await setMonitored({ kind: "series", tvdbId: 900, season: 9 }, true)).toEqual({ ok: false, message: "This season is no longer listed." });
    expect(await setMonitored({ kind: "series", tvdbId: 900, season: 2, episodes: [9] }, true)).toEqual({ ok: false, message: "This episode is no longer listed." });
    vi.mocked(getServiceSecret).mockResolvedValue(null);
    expect((await setMonitored({ kind: "movie", tmdbId: 100 }, true)).ok).toBe(false);
    expect(sent).toEqual([]);
  });

  it.each([
    null,
    { kind: "movie", tmdbId: "7" },
    { kind: "show", tvdbId: 900 },
    { kind: "series", tvdbId: -1 },
    { kind: "series", tvdbId: 900, season: 1.5 },
    { kind: "series", tvdbId: 900, episodes: [1] },
    { kind: "series", tvdbId: 900, season: 1, episodes: [] },
  ])("refuses %j", async (target) => {
    expect(await setMonitored(target as never, true)).toEqual({ ok: false, message: "That can't be changed." });
    expect(await startSearch(target as never)).toEqual({ ok: false, message: "That can't be changed." });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("doesn't pass a broken session off as a refusal", async () => {
    vi.mocked(getSessionUser).mockRejectedValue(new Error("no database"));
    await expect(setMonitored({ kind: "movie", tmdbId: 100 }, true)).rejects.toThrow("no database");
  });

  it("refuses a person with only library read", async () => {
    signIn("user", { library: "read" });
    const refused = { ok: false, message: "You may not change the library." };
    expect(await setMonitored({ kind: "movie", tmdbId: 100 }, true)).toEqual(refused);
    expect(await startSearch({ kind: "movie", tmdbId: 100 })).toEqual(refused);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("startSearch", () => {
  it.each<[MonitorTarget, string, unknown]>([
    [{ kind: "movie", tmdbId: 100 }, "radarr", { name: "MoviesSearch", movieIds: [7] }],
    [{ kind: "series", tvdbId: 900 }, "sonarr", { name: "SeriesSearch", seriesId: 5 }],
    [{ kind: "series", tvdbId: 900, season: 2 }, "sonarr", { name: "SeasonSearch", seriesId: 5, seasonNumber: 2 }],
    [{ kind: "series", tvdbId: 900, season: 2, episodes: [2] }, "sonarr", { name: "EpisodeSearch", episodeIds: [52] }],
  ])("posts the command for %j", async (target, service, body) => {
    expect(await startSearch(target)).toEqual({ ok: true, service, commandId: nextCommand });
    expect(sent).toEqual([{ method: "POST", path: "/api/v3/command", body }]);
    expect(await rows()).toMatchObject([{ action: "Search", serviceId: service, ok: true }]);
  });

  it("names a hidden service by its alias, which the route takes back", async () => {
    signIn("user", { library: "write" });
    vi.mocked(getServiceAccess).mockResolvedValue(() => false);
    const started = await startSearch({ kind: "movie", tmdbId: 100 });
    expect(started).toEqual({ ok: true, service: "s6", commandId: nextCommand });
    command = { name: "MoviesSearch", status: "started", message: "Radarr says hi" };
    expect(await poll("s6", nextCommand)).toEqual({ code: 200, body: { status: "started" } });
  });

  it("says why it couldn't start", async () => {
    fail = (_u, method) => (method === "POST" ? Response.json({}, { status: 500 }) : undefined);
    const result = await startSearch({ kind: "movie", tmdbId: 100 });
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining("The search couldn't be started.") });
    fail = (_u, method) => (method === "POST" ? Response.json({}) : undefined);
    expect((await startSearch({ kind: "movie", tmdbId: 100 })).ok).toBe(false);
  });
});

describe("GET /api/media/command", () => {
  const search = async (target: MonitorTarget) => {
    const started = await startSearch(target);
    if (!started.ok) throw new Error(started.message);
    return started.commandId;
  };
  const movieItem = (downloadId: string, tmdbId = 100) => ({ id: downloadId.length * 100 + tmdbId, downloadId, movie: { tmdbId } });

  it.each(["queued", "started", "completed", "failed", "aborted", "cancelled", "orphaned"])("reports %s", async (status) => {
    const id = await search({ kind: "movie", tmdbId: 100 });
    command = { name: "MoviesSearch", status, message: "Done, see http://x.lan/a?apikey=1" };
    const { code, body } = await poll("radarr", id);
    expect(code).toBe(200);
    expect(body).toEqual({ status, message: "Done, see [url]", ...(status === "completed" ? { started: false } : {}) });
  });

  it("says a download started only for a new item of that title", async () => {
    queue = [movieItem("old")];
    const id = await search({ kind: "movie", tmdbId: 100 });
    command = { name: "MoviesSearch", status: "completed" };
    queue = [movieItem("old"), movieItem("other", 55)];
    expect((await poll("radarr", id)).body.started).toBe(false);
    queue = [movieItem("old"), movieItem("new")];
    expect((await poll("radarr", id)).body.started).toBe(true);
  });

  it("looks only at the searched season and episode", async () => {
    const item = (downloadId: string, season: number, episode: number) => ({ id: season * 100 + episode, downloadId, series: { tvdbId: 900 }, episode: { seasonNumber: season, episodeNumber: episode } });
    const one = await search({ kind: "series", tvdbId: 900, season: 2, episodes: [2] });
    const whole = await search({ kind: "series", tvdbId: 900, season: 2 });
    queue = [item("a", 2, 3), item("b", 1, 2)];
    command = { name: "EpisodeSearch", status: "completed" };
    expect((await poll("sonarr", one)).body.started).toBe(false);
    command = { name: "SeasonSearch", status: "completed" };
    expect((await poll("sonarr", whole)).body.started).toBe(true);
  });

  it("claims neither when the queue couldn't be read", async () => {
    fail = (u) => (u.pathname === "/api/v3/queue" ? new Response("", { status: 500 }) : undefined);
    const id = await search({ kind: "series", tvdbId: 900 });
    command = { name: "SeriesSearch", status: "completed" };
    expect((await poll("sonarr", id)).body).toEqual({ status: "completed" });
  });

  it("reads only searches Aerie started", async () => {
    const id = await search({ kind: "movie", tmdbId: 100 });
    fetchMock.mockClear();
    expect((await poll("radarr", 999)).code).toBe(404);
    expect((await poll("sonarr", 999)).code).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
    command = { name: "Backup", status: "completed" };
    expect((await poll("radarr", id)).code).toBe(404);
    fail = () => new Response("", { status: 500 });
    expect((await poll("radarr", id)).code).toBe(502);
  });

  it("checks who asks and what for", async () => {
    for (const [service, id] of [["plex", "1"], ["radarr", "0"], ["radarr", "1x"]]) expect((await poll(service, id)).code).toBe(400);
    signIn("user", { library: "read" });
    expect((await poll("radarr", 1)).code).toBe(403);
    vi.mocked(auth as unknown as () => Promise<unknown>).mockResolvedValue(null);
    expect((await poll("radarr", 1)).code).toBe(401);
  });
});
