// Searching and grabbing releases: the real route and the real action against a stubbed fetch.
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

import { grabRelease } from "@/app/(portal)/library/actions";
import { GET } from "@/app/api/media/releases/route";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { KEEP_MS, MAX_SEARCHES, searchReleases, WAIT_MS } from "@/lib/media/releases";
import { MAX_RELEASES } from "@/lib/media/releaseTypes";

const signIn = (role: "admin" | "user", levels: Partial<SectionLevels>, id = "u1") =>
  vi.mocked(getSessionUser).mockResolvedValue({ id, name: "Bo", role, groups: [], levels: { ...NO_LEVELS, ...levels } } as never);
const admin = (id = "u1") => signIn("admin", ADMIN_LEVELS, id);
const rows = () => db.select().from(schema.actionLog);

const HASH = "c9e15763f722f23e98a29decdfae341b98d53056";
const GUID = "https://indexer.example/details/998877?passkey=PASSKEY123";
const SECRETS = ["PASSKEY123", "indexer.example", "magnet:", HASH, "998877", "secret-key", "downloadUrl", "guid", "infoHash"];

const release = (n: number, extra: Record<string, unknown> = {}) => ({
  guid: n === 0 ? GUID : `${GUID}&n=${n}`,
  indexerId: 3,
  indexer: "Lantern",
  title: `Film.${n}`,
  protocol: "torrent",
  ageMinutes: 90,
  size: 1000,
  seeders: 7,
  quality: { quality: { name: "WEBDL-1080p" } },
  customFormats: [{ name: "HDR" }],
  customFormatScore: 5,
  languages: [{ name: "English" }],
  rejected: false,
  rejections: [],
  infoHash: HASH,
  magnetUrl: `magnet:?xt=urn:btih:${HASH}`,
  downloadUrl: "https://indexer.example/dl/998877?apikey=PASSKEY123",
  infoUrl: GUID,
  commentUrl: GUID,
  ...extra,
});

let found: unknown[] = [];
let answer: (url: URL, method: string, signal?: AbortSignal | null) => Response | Promise<Response> | undefined = () => undefined;
const sent: { path: string; search: string; method: string; body: unknown }[] = [];

const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
  const url = new URL(input);
  const method = init?.method ?? "GET";
  sent.push({ path: url.pathname, search: url.search, method, body: init?.body ? JSON.parse(init.body as string) : undefined });
  const own = await answer(url, method, init?.signal);
  if (own) return own;
  if (url.pathname === "/api/v3/movie") return Response.json([{ id: 7, tmdbId: 100, title: "Film" }]);
  if (url.pathname === "/api/v3/series") return Response.json([{ id: 5, tvdbId: 900, title: "Harbour" }]);
  if (url.pathname === "/api/v3/episode") return Response.json([{ id: 52, seasonNumber: 2, episodeNumber: 2 }]);
  if (url.pathname === "/api/v3/release" && method === "GET") return Response.json(found);
  return Response.json({});
});

const get = async (query: string) => {
  const res = await GET(new NextRequest(`http://app/api/media/releases?${query}`));
  const text = await res.text();
  return { code: res.status, text, body: JSON.parse(text) };
};
const search = async () => (await get("kind=movie&id=100")).body.searchId as string;
const searches = () => sent.filter((s) => s.path === "/api/v3/release" && s.method === "GET");
const grabs = () => sent.filter((s) => s.path === "/api/v3/release" && s.method === "POST");

let logged: string[] = [];

beforeAll(async () => {
  await ensureDb();
});
beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  logged = [];
  vi.spyOn(console, "warn").mockImplementation((...args) => void logged.push(args.join(" ")));
  vi.mocked(getServiceConfigs).mockResolvedValue([
    { id: "radarr", name: "Radarr", host: "radarr.lan", cat: "arr", active: true },
    { id: "sonarr", name: "Sonarr", host: "sonarr.lan", cat: "arr", active: true },
  ] as never);
  vi.mocked(getServiceSecret).mockResolvedValue("secret-key");
  vi.mocked(getServiceAccess).mockResolvedValue(() => true);
  vi.mocked(auth as unknown as () => Promise<unknown>).mockResolvedValue({ user: { id: "u1" } });
  admin();
  found = [release(0), release(1, { rejected: true, rejections: ["Not wanted"], protocol: "usenet" })];
  answer = () => undefined;
  sent.length = 0;
  await db.delete(schema.actionLog);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GET /api/media/releases", () => {
  it("answers 401 without a session and 403 without library write, asking nothing upstream", async () => {
    signIn("user", { library: "read" });
    expect((await get("kind=movie&id=100")).code).toBe(403);
    expect((await get("searchId=x")).code).toBe(403);
    vi.mocked(auth as unknown as () => Promise<unknown>).mockResolvedValue(null);
    expect((await get("kind=movie&id=100")).code).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["kind=movie", "kind=movie&id=0", "kind=movie&id=1&season=1", "kind=series&id=900", "kind=series&id=900&episode=1", "kind=series&id=900&season=x", "kind=show&id=1"])(
    "refuses %s",
    async (query) => {
      expect((await get(query)).code).toBe(400);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["kind=movie&id=100", "?movieId=7"],
    ["kind=series&id=900&season=2", "?seriesId=5&seasonNumber=2"],
    ["kind=series&id=900&season=2&episode=2", "?episodeId=52"],
  ])("searches for %s with ids it read itself", async (query, upstream) => {
    expect((await get(query)).code).toBe(200);
    expect(searches().map((s) => s.search)).toEqual([upstream]);
  });

  it("returns the facts about each release and no address, GUID or hash", async () => {
    signIn("user", { library: "write" });
    found = [release(0, { title: `Film ${GUID}`, rejections: [`see magnet:?xt=urn:btih:${HASH}`, { reason: `hash ${HASH}` }] })];
    const { body, text } = await get("kind=movie&id=100");
    expect(body).toMatchObject({ status: "done" });
    expect(body).not.toHaveProperty("service");
    expect(body.releases[0]).toEqual({
      index: 0,
      title: "Film [redacted]",
      indexer: "Lantern",
      protocol: "torrent",
      ageMinutes: 90,
      size: 1000,
      seeders: 7,
      quality: "WEBDL-1080p",
      customFormats: ["HDR"],
      customFormatScore: 5,
      languages: ["English"],
      rejected: true,
      rejections: ["see [url]", "hash [redacted]"],
    });
    for (const secret of SECRETS) expect(text).not.toContain(secret);
  });

  it("keeps no more releases of a search than the limit", async () => {
    found = Array.from({ length: MAX_RELEASES + 3 }, (_, i) => release(i));
    expect((await get("kind=movie&id=100")).body.releases).toHaveLength(MAX_RELEASES);
  });

  it("waits out a search slower than 5 seconds, then hands it to the next ask, sharing one upstream call", async () => {
    vi.useFakeTimers();
    let finish!: () => void;
    let signal: AbortSignal | undefined;
    answer = (url, _m, s) => {
      if (url.pathname !== "/api/v3/release") return undefined;
      signal = s!;
      return new Promise<Response>((resolve) => (finish = () => resolve(Response.json(found))));
    };
    const first = get("kind=movie&id=100");
    const second = get("kind=movie&id=100");
    await vi.advanceTimersByTimeAsync(WAIT_MS + 100);
    const a = await first;
    const b = await second;
    expect([a.code, b.code]).toEqual([202, 202]);
    expect(a.body.status).toBe("searching");
    expect(a.body.searchId).not.toBe(b.body.searchId);
    expect(signal!.aborted).toBe(false);
    expect(searches()).toHaveLength(1);

    const next = get(`searchId=${a.body.searchId}`);
    await vi.advanceTimersByTimeAsync(10);
    finish();
    expect((await next).body).toMatchObject({ status: "done", releases: [{ index: 0 }, { index: 1 }] });
  });

  it("gives up on the upstream after 120 seconds", async () => {
    vi.useFakeTimers();
    answer = (url, _m, signal) =>
      url.pathname === "/api/v3/release"
        ? new Promise<Response>((_r, reject) => signal!.addEventListener("abort", () => reject(new Error("This operation was aborted"))))
        : undefined;
    const first = get("kind=movie&id=100");
    await vi.advanceTimersByTimeAsync(WAIT_MS + 100);
    const { searchId } = (await first).body;
    await vi.advanceTimersByTimeAsync(120_000);
    expect((await get(`searchId=${searchId}`)).body).toEqual({ status: "failed", message: "The search failed. radarr took too long to answer." });
  });

  it.each([
    ["an error with addresses in it", () => Response.json({ message: `Failed: ${GUID} magnet:?xt=urn:btih:${HASH}` }, { status: 500 }), "Failed: [url] [url]"],
    ["a broken answer", () => new Response(`[{"downloadUrl":"${GUID}`), "radarr sent an answer that couldn't be read."],
    ["a bare status", () => new Response("no", { status: 503 }), "radarr answered HTTP 503."],
  ])("keeps %s out of the answer and the log", async (_name, response, why) => {
    answer = (url) => (url.pathname === "/api/v3/release" ? response() : undefined);
    const forAdmin = await get("kind=movie&id=100");
    expect(forAdmin).toMatchObject({ code: 502, body: { message: `The search failed. ${why}` } });
    signIn("user", { library: "write" });
    expect((await get("kind=movie&id=100")).body.message).toBe("The search failed. Please try again.");
    expect(logged.length).toBeGreaterThan(0);
    for (const secret of ["PASSKEY123", HASH]) expect(logged.join("\n") + forAdmin.text).not.toContain(secret);
  });

  it("says why a search couldn't start", async () => {
    expect(await get("kind=movie&id=101")).toMatchObject({ code: 404, body: { message: "This title is no longer in the library." } });
    vi.mocked(getServiceSecret).mockResolvedValue(null);
    expect(await get("kind=movie&id=100")).toMatchObject({ code: 502, body: { message: "The search couldn't be started. radarr is not set up" } });
  });

  it("keeps a search from everyone but the person who started it", async () => {
    const searchId = await search();
    admin("u2");
    expect(await get(`searchId=${searchId}`)).toMatchObject({ code: 404, body: { status: "expired", message: "Search again." } });
    expect(await grabRelease({ searchId, index: 0 })).toEqual({ ok: false, searchAgain: true, message: "Search again." });
    expect(grabs()).toEqual([]);
  });

  it("forgets the oldest search when the store is full", async () => {
    const ids: string[] = [];
    for (let i = 0; i <= MAX_SEARCHES; i++) ids.push(await search());
    expect((await get(`searchId=${ids[0]}`)).code).toBe(404);
    expect((await get(`searchId=${ids[1]}`)).code).toBe(200);
    expect((await get(`searchId=${ids[MAX_SEARCHES]}`)).code).toBe(200);
  });
});

describe("searchReleases", () => {
  it.each([{}, { season: 2, episodes: [1, 2] }])("searches one season or one episode only, not %j", async (part) => {
    const user = await getSessionUser();
    expect(await searchReleases(user, { kind: "series", tvdbId: 900, ...part })).toMatchObject({ status: "failed" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("drops a finished search before one that is still running", async () => {
    vi.useFakeTimers();
    let finish!: () => void;
    answer = (url) =>
      url.searchParams.get("seriesId") ? new Promise<Response>((resolve) => (finish = () => resolve(Response.json(found)))) : undefined;
    const slow = get("kind=series&id=900&season=2");
    await vi.advanceTimersByTimeAsync(WAIT_MS + 100);
    const { searchId } = (await slow).body;
    for (let i = 0; i <= MAX_SEARCHES; i++) await search();
    finish();
    expect((await get(`searchId=${searchId}`)).body.status).toBe("done");
  });
});

describe("grabRelease", () => {
  it("sends the stored GUID and indexer and records the grab without them", async () => {
    const searchId = await search();
    expect(await grabRelease({ searchId, index: 0 })).toEqual({ ok: true });
    expect(grabs()).toMatchObject([{ body: { guid: GUID, indexerId: 3 } }]);
    const log = await rows();
    expect(log).toMatchObject([{ action: "Grab release", serviceId: "radarr", target: "Film: Film.0", ok: true }]);
    for (const secret of SECRETS) expect(JSON.stringify(log)).not.toContain(secret);
  });

  it("is refused without library write", async () => {
    const searchId = await search();
    signIn("user", { library: "read" });
    expect(await grabRelease({ searchId, index: 0 })).toEqual({ ok: false, message: "You may not change the library." });
    expect(grabs()).toEqual([]);
  });

  it("takes a rejected release only with force", async () => {
    const searchId = await search();
    expect(await grabRelease({ searchId, index: 1 })).toEqual({ ok: false, rejected: true, message: "This release was rejected." });
    expect(grabs()).toEqual([]);
    expect(await grabRelease({ searchId, index: 1, force: true })).toEqual({ ok: true });
    expect(grabs()).toHaveLength(1);
  });

  it("asks to search again after 25 minutes", async () => {
    const searchId = await search();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + KEEP_MS + 1000);
    expect(await grabRelease({ searchId, index: 0 })).toEqual({ ok: false, searchAgain: true, message: "Search again." });
    expect((await get(`searchId=${searchId}`)).code).toBe(404);
    expect(grabs()).toEqual([]);
  });

  it("asks to search again when the *arr no longer has the release", async () => {
    const searchId = await search();
    answer = (_u, method) => (method === "POST" ? Response.json({ message: "Couldn't find requested release in cache" }, { status: 404 }) : undefined);
    expect(await grabRelease({ searchId, index: 0 })).toEqual({ ok: false, searchAgain: true, message: "Search again." });
    expect(await rows()).toMatchObject([{ ok: false }]);
    expect((await get(`searchId=${searchId}`)).code).toBe(404);
  });

  it("keeps addresses in the upstream's reason out of the answer, the log and the operations log", async () => {
    const searchId = await search();
    answer = (_u, method) =>
      method === "POST" ? Response.json({ message: `Download failed: ${GUID} magnet:?xt=urn:btih:${HASH}` }, { status: 500 }) : undefined;
    const result = await grabRelease({ searchId, index: 0 });
    expect(result).toEqual({ ok: false, message: "The release couldn't be grabbed. Download failed: [redacted] [url]" });
    const everything = JSON.stringify(result) + logged.join("\n") + JSON.stringify(await rows());
    for (const secret of ["PASSKEY123", "indexer.example", HASH]) expect(everything).not.toContain(secret);
    expect(await rows()).toMatchObject([{ ok: false, error: "Download failed: [redacted] [url]" }]);
    signIn("user", { library: "write" });
    expect(await grabRelease({ searchId, index: 0 })).toEqual({ ok: false, message: "The release couldn't be grabbed. Please try again." });
  });

  it("sends nothing for a title that is gone or an input that isn't a release", async () => {
    const searchId = await search();
    const invalid = { ok: false, message: "That release can't be grabbed." };
    for (const input of [null, { searchId }, { searchId, index: 9 }, { searchId, index: -1 }, { searchId, index: "0" }]) {
      expect(await grabRelease(input as never)).toEqual(invalid);
    }
    answer = (url) => (url.pathname === "/api/v3/movie" ? Response.json([]) : undefined);
    expect(await grabRelease({ searchId, index: 0 })).toEqual({ ok: false, message: "This title is no longer in the library." });
    expect(grabs()).toEqual([]);
  });
});
