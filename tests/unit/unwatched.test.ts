// Titles nobody watches: the real action and route handlers against a stubbed fetch.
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

import { removeUnwatched } from "@/app/(portal)/library/space/actions";
import { GET as BINS } from "@/app/api/library/unwatched/bins/route";
import { GET } from "@/app/api/library/unwatched/route";
import { auth } from "@/auth";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import type { RemoveUnwatchedResult, UnwatchedPage } from "@/lib/media/unwatchedTypes";
import { getSessionUser } from "@/lib/session";

const USER = "keeper@example.test";
const signIn = (role: "admin" | "user", levels: Partial<SectionLevels>) =>
  vi.mocked(getSessionUser).mockResolvedValue({ id: USER, name: "Bo", email: USER, role, groups: [], levels: { ...NO_LEVELS, ...levels } } as never);

const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY).toISOString();
const seconds = (n: number) => Math.floor((Date.now() - n * DAY) / 1000);

interface Rec {
  id: number;
  tmdbId: number;
  tvdbId?: number;
  title: string;
  year: number;
  added: string;
  status?: string;
  sizeOnDisk?: number;
  movieFile?: { dateAdded?: string };
  statistics?: { sizeOnDisk: number };
}
const movie = (id: number, title: string, size: number, patch: Partial<Rec> = {}): Rec => ({
  id,
  tmdbId: id * 100,
  title,
  year: 2020,
  added: daysAgo(800),
  sizeOnDisk: size,
  movieFile: { dateAdded: daysAgo(700) },
  ...patch,
});
const show = (id: number, title: string, size: number, patch: Partial<Rec> = {}): Rec => ({
  id,
  tmdbId: id * 100,
  tvdbId: id * 1000,
  title,
  year: 2021,
  added: daysAgo(800),
  status: "ended",
  statistics: { sizeOnDisk: size },
  ...patch,
});

let movies: Rec[];
let shows: Rec[];
let episodeFiles: Record<number, { dateAdded?: string }[]>;
let lastPlayed: Record<string, number>;
let plays: { movie: object[]; episode: object[] };
let sessions: object[];
let queue: object[];
let requests: object[];
let issues: object[];
let users: object[];
let bins: Record<string, unknown>;
let fail: (url: URL, method: string) => Response | Error | undefined;
const sent: string[] = [];

const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
  const url = new URL(input);
  const method = init?.method ?? "GET";
  const host = url.host.split(".")[0];
  const p = url.pathname;
  if (method === "DELETE") sent.push(`${host}${p}${url.search}`);
  const failed = fail(url, method);
  if (failed instanceof Error) throw failed;
  if (failed) return failed;

  if (p === "/api/v2") {
    const cmd = url.searchParams.get("cmd");
    const type = url.searchParams.get("media_type") as "movie" | "episode" | null;
    const section = url.searchParams.get("section_id") === "1" ? movies : shows;
    const data =
      cmd === "get_activity"
        ? { sessions }
        : cmd === "get_users"
          ? users
          : cmd === "get_libraries_table"
            ? { data: [{ section_id: 1, keep_history: 1 }, { section_id: 2, keep_history: 1 }] }
            : cmd === "get_libraries"
              ? [{ section_id: 1, section_type: "movie" }, { section_id: 2, section_type: "show" }]
              : cmd === "get_history"
                ? type
                  ? { data: plays[type], recordsFiltered: plays[type].length }
                  : { data: [{ date: seconds(900) }] }
                : { data: section.map((r) => ({ title: r.title, year: r.year, last_played: lastPlayed[r.title] ?? "" })) };
    return Response.json({ response: { result: "success", data } });
  }
  if (host === "overseerr") {
    if (p === "/api/v1/request") return Response.json({ pageInfo: { results: requests.length }, results: requests });
    if (p === "/api/v1/issue") return Response.json({ pageInfo: { results: issues.length }, results: issues });
    if (p.startsWith("/api/v1/media/")) return new Response(null, { status: 204 });
    return Response.json({ mediaInfo: { id: 41 } });
  }
  if (p === "/api/v3/config/mediamanagement") return Response.json({ recycleBin: bins[host] });
  if (p === "/api/v3/queue") return Response.json({ records: queue, totalRecords: queue.length });
  if (p === "/api/v3/episodefile") return Response.json(episodeFiles[Number(url.searchParams.get("seriesId"))] ?? []);
  const list = host === "radarr" ? movies : shows;
  const one = /^\/api\/v3\/(movie|series)\/(\d+)$/.exec(p);
  if (one) {
    const found = list.find((r) => r.id === Number(one[2]));
    if (!found) return new Response(null, { status: 404 });
    if (method === "DELETE") list.splice(list.indexOf(found), 1);
    return Response.json(method === "DELETE" ? {} : found);
  }
  const id = url.searchParams.get("tmdbId") ?? url.searchParams.get("tvdbId");
  if (p === "/api/v3/movie") return Response.json(id ? list.filter((r) => r.tmdbId === Number(id)) : list);
  if (p === "/api/v3/series") return Response.json(id ? list.filter((r) => r.tvdbId === Number(id)) : list);
  return new Response(null, { status: 404 });
});

const list = async (query = "") => {
  const res = await GET(new NextRequest(`http://app/api/library/unwatched${query}`));
  return { code: res.status, body: (await res.json()) as UnwatchedPage };
};
const titles = async () => (await list()).body.items.map((t) => t.title);
type Ref = { kind: "movie" | "series"; externalId: number };
const FILM: Ref = { kind: "movie", externalId: 100 };
const SHOW: Ref = { kind: "series", externalId: 1000 };
const remove = async (refs: Ref[], extra: { bins?: object; exclude?: boolean } = {}) =>
  (await removeUnwatched({ titles: refs, bins: { movie: true, series: true }, ...extra } as never)) as Extract<RemoveUnwatchedResult, { ok: true }>;
const arrDeletes = () => sent.filter((s) => !s.startsWith("overseerr"));
const down = () => Response.json({ message: "down" }, { status: 500 });

beforeAll(async () => {
  await ensureDb();
  await db.insert(schema.users).values({ id: USER, name: "Bo", email: USER, role: "user", createdAt: new Date() } as never).onConflictDoNothing();
});
beforeEach(async () => {
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.mocked(getServiceConfigs).mockResolvedValue(
    ["radarr", "sonarr", "overseerr", "tautulli"].map((id) => ({ id, name: id, host: `${id}.lan`, cat: "automation", active: true })) as never,
  );
  vi.mocked(getServiceSecret).mockResolvedValue("secret-key");
  vi.mocked(auth).mockResolvedValue({ user: { id: USER } } as never);
  signIn("admin", ADMIN_LEVELS);
  movies = [movie(1, "Film", 5000), movie(2, "Bigger", 9000), movie(3, "Lately", 7000)];
  shows = [show(1, "Old Show", 6000), show(2, "Running", 8000, { status: "continuing" })];
  episodeFiles = { 1: [{ dateAdded: daysAgo(700) }], 2: [{ dateAdded: daysAgo(700) }] };
  lastPlayed = { Lately: seconds(30), Bigger: seconds(500) };
  plays = { movie: [], episode: [] };
  sessions = [];
  queue = [];
  requests = [];
  issues = [];
  users = [{ user_id: 1, is_active: 1, keep_history: 1 }];
  bins = { radarr: "/bin", sonarr: "/bin" };
  fail = () => undefined;
  sent.length = 0;
  clearTtlCache();
  await db.delete(schema.keptTitles);
  await db.delete(schema.replacements);
  await db.delete(schema.actionLog);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("GET /api/library/unwatched", () => {
  it("lists what nobody watched for 12 months, ended series only, largest first", async () => {
    const { body } = await list();
    expect(body.items.map((t) => [t.title, t.sizeBytes, t.lastPlayed === null])).toEqual([
      ["Bigger", 9000, false],
      ["Old Show", 6000, true],
      ["Film", 5000, true],
    ]);
    expect(body).toMatchObject({ total: 3, totalBytes: 20000, unchecked: [] });
    expect(body.items[1]).toMatchObject({ kind: "series", externalId: 1000, tmdbId: 100 });
  });

  it("draws the line at 12 months, for plays and for files", async () => {
    lastPlayed = { Film: seconds(360), Bigger: seconds(370) };
    movies[2].movieFile = { dateAdded: daysAgo(360) };
    shows = [];
    expect(await titles()).toEqual(["Bigger"]);
  });

  it("doesn't call a series old that got new files, and lists none whose file dates are missing", async () => {
    shows = [show(1, "Old Show", 6000), show(3, "Undated", 100)];
    episodeFiles = { 1: [{ dateAdded: daysAgo(700) }, { dateAdded: daysAgo(30) }], 3: [{}] };
    const { body } = await list();
    expect(body.items.map((t) => t.title)).toEqual(["Bigger", "Film"]);
    expect(body.unchecked).toEqual(["seriesFiles"]);
  });

  it("counts a play of one episode under another rating key for the whole series", async () => {
    plays.episode = [{ grandparent_title: "Old Show", title: "Two", year: 2023, date: seconds(20) }];
    expect(await titles()).toEqual(["Bigger", "Film"]);
  });

  it("leaves out and counts what is playing, downloading, asked for, reported or protected", async () => {
    movies = ["Plays", "Loads", "Waits", "Coming", "Broken", "Kept", "Swapped", "Here"].map((t, i) => movie(i + 1, t, 100));
    shows = [];
    lastPlayed = {};
    sessions = [{ session_key: "1", media_type: "movie", title: "Plays", year: "2020", full_title: "Plays", user: "a", player: "tv" }];
    queue = [{ id: 1, movie: { tmdbId: 200 }, downloadId: "d" }];
    requests = [
      { id: 1, status: 1, type: "movie", media: { tmdbId: 300, status: 5 } },
      { id: 2, status: 2, type: "movie", media: { tmdbId: 400, status: 3 } },
      // Approved and here, and declined: neither is open.
      { id: 3, status: 2, type: "movie", media: { tmdbId: 800, status: 5 } },
      { id: 4, status: 3, type: "movie", media: { tmdbId: 800, status: 1 } },
    ];
    issues = [{ id: 1, status: 1, media: { tmdbId: 500, mediaType: "movie" } }];
    await db.insert(schema.keptTitles).values({ kind: "movie", externalId: 600, title: "Kept", userId: USER, keptAt: new Date(), until: new Date(Date.now() + DAY) });
    await db.insert(schema.replacements).values({
      kind: "movie", externalId: 700, title: "Swapped", serviceId: "radarr", recordId: 7, oldFiles: [], releaseTitle: "x", releaseSize: 1,
      state: "downloading", monitoredBefore: {} as never, byUserId: USER, createdAt: new Date(), updatedAt: new Date(),
    });
    const { body } = await list();
    expect(body.items.map((t) => t.title)).toEqual(["Here"]);
    expect(body.leftOut).toEqual({ playing: 1, downloading: 1, requested: 2, reported: 1, protected: 1, replacing: 1 });
  });

  it.each([
    ["playing", (u: URL) => u.searchParams.get("cmd") === "get_activity"],
    ["requests", (u: URL) => u.pathname === "/api/v1/request"],
    ["reports", (u: URL) => u.pathname === "/api/v1/issue"],
  ])("lists nothing when %s can't be read", async (what, matches) => {
    fail = (u) => (matches(u) ? down() : undefined);
    const { body } = await list();
    expect(body.items).toEqual([]);
    expect(body.unchecked).toContain(what);
  });

  it("lists no movies when their queue can't be read", async () => {
    fail = (u) => (u.host === "radarr.lan" && u.pathname === "/api/v3/queue" ? down() : undefined);
    const { body } = await list();
    expect(body.items.map((t) => t.title)).toEqual(["Old Show"]);
    expect(body.unchecked).toEqual(["movies"]);
  });

  it("says when there is no title to look at", async () => {
    movies = [];
    shows = [];
    expect((await list()).body).toMatchObject({ empty: true, items: [] });
  });

  it("suggests nothing without a history", async () => {
    users = [{ user_id: 1, is_active: 1, keep_history: 0 }];
    const { body } = await list();
    expect(body).toMatchObject({ items: [], history: { known: false, why: "untracked" } });
  });

  it("names who asked only with `approvals` read, and never an address", async () => {
    requests = [{ id: 1, status: 5, type: "movie", media: { tmdbId: 100, status: 5 }, requestedBy: { id: 2, email: "ada@example.test" } }];
    expect((await list()).body.items.find((t) => t.title === "Film")?.askedBy).toBe("ada");
    signIn("user", { library: "write" });
    const { body } = await list();
    expect(JSON.stringify(body)).not.toContain("askedBy");
  });

  it("is for `library` write only", async () => {
    signIn("user", { library: "read" });
    expect((await list()).code).toBe(403);
    expect((await BINS(new Request("http://aerie.example/api"))).status).toBe(403);
    signIn("admin", ADMIN_LEVELS);
    expect((await list("?page=0")).code).toBe(400);
    expect(await (await BINS(new Request("http://aerie.example/api"))).json()).toEqual({ movie: true, series: true });
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await list()).code).toBe(401);
    expect((await BINS(new Request("http://aerie.example/api"))).status).toBe(401);
  });
});

describe("removeUnwatched", () => {
  const THREE: Ref[] = [FILM, { kind: "movie", externalId: 200 }, SHOW];
  const reads = (match: (u: URL) => boolean) => fetchMock.mock.calls.filter((c) => match(new URL(c[0]))).length;

  it("reads the lists, the plays, the requests and the reports once for a batch", async () => {
    fetchMock.mockClear();
    expect((await remove(THREE)).results.map((r) => r.status)).toEqual(["removed", "removed", "removed"]);
    expect(reads((u) => u.pathname === "/api/v3/movie" && !u.searchParams.has("tmdbId"))).toBe(1);
    expect(reads((u) => u.pathname === "/api/v3/series" && !u.searchParams.has("tvdbId"))).toBe(1);
    expect(reads((u) => u.searchParams.get("cmd") === "get_history" && u.searchParams.get("media_type") === "movie")).toBe(1);
    expect(reads((u) => u.pathname === "/api/v1/request")).toBe(1);
    expect(reads((u) => u.pathname === "/api/v1/issue")).toBe(1);
  });

  it.each([
    ["is playing by then", () => (sessions = [{ session_key: "1", media_type: "movie", title: "Bigger", guids: ["tmdb://200"] }]), "It is playing."],
    ["has a new file by then", () => (movies[1].movieFile = { dateAdded: daysAgo(1) }), "It has files that arrived in the last 12 months."],
  ])("judges every title right before removing it: the next one %s", async (_, change, message) => {
    fail = (_url, method) => {
      if (method === "DELETE") change();
      return undefined;
    };
    expect((await remove([FILM, { kind: "movie", externalId: 200 }])).results).toMatchObject([{ status: "removed" }, { status: "skipped", message }]);
  });

  it("removes each title with its files, one after another, and records it", async () => {
    const r = await remove([FILM, SHOW, FILM], { exclude: true });
    expect(r.results.map((x) => x.status)).toEqual(["removed", "removed"]);
    expect(arrDeletes()).toEqual([
      "radarr/api/v3/movie/1?deleteFiles=true&addImportExclusion=true",
      "sonarr/api/v3/series/1?deleteFiles=true&addImportListExclusion=true",
    ]);
    const log = await db.select().from(schema.actionLog);
    expect(log.map((l) => l.action)).toContain("Remove and delete files");
  });

  it("is refused with only `library` read", async () => {
    signIn("user", { library: "read" });
    expect(await removeUnwatched({ titles: [FILM], bins: {} })).toMatchObject({ ok: false });
    expect(sent).toEqual([]);
  });

  it.each([[[]], [Array.from({ length: 51 }, (_, i) => ({ kind: "movie", externalId: i + 1 }))], [[{ kind: "music", externalId: 1 }]], [[{ kind: "movie", externalId: "100" }]]])(
    "takes no bad list (%#)",
    async (refs) => {
      expect(await removeUnwatched({ titles: refs as never, bins: {} })).toMatchObject({ ok: false });
      expect(sent).toEqual([]);
    },
  );

  // Everything was listed, then changed: the caches still hold the old answers.
  it.each([
    ["watched", () => (lastPlayed = { Film: seconds(1) }), "watched in the last 12 months"],
    ["played under another key", () => (plays.movie = [{ title: "Film", year: 2020, date: seconds(1) }]), "watched in the last 12 months"],
    ["playing", () => (sessions = [{ media_type: "movie", title: "Film", year: "2020", full_title: "Film", user: "a", player: "tv" }]), "It is playing."],
    ["downloading", () => (queue = [{ id: 1, movie: { tmdbId: 100 }, downloadId: "d" }]), "It is downloading."],
    ["asked for", () => (requests = [{ id: 1, status: 1, type: "movie", media: { tmdbId: 100 } }]), "It has been asked for."],
    ["reported", () => (issues = [{ id: 1, status: 1, media: { tmdbId: 100, mediaType: "movie" } }]), "A problem with it has been reported."],
    ["replaced by a new file", () => (movies[0].movieFile = { dateAdded: daysAgo(1) }), "arrived in the last 12 months"],
    ["gone", () => (movies = movies.slice(1)), "no longer in the library"],
    ["untracked", () => (users = [{ is_active: 1, keep_history: 0 }]), "Nothing is suggested"],
    ["unanswered", () => (fail = (u) => (u.pathname === "/api/v1/request" ? down() : undefined)), "requests can’t all be read"],
  ])("skips a title that is %s in the meantime", async (_, change, words) => {
    expect(await titles()).toContain("Film");
    change();
    const r = await remove([FILM]);
    expect(r.results).toEqual([{ ...FILM, status: "skipped", message: expect.stringContaining(words) }]);
    expect(sent).toEqual([]);
  });

  it("skips a protected title and a series that runs again", async () => {
    await db.insert(schema.keptTitles).values({ kind: "movie", externalId: 100, title: "Film", userId: USER, keptAt: new Date(), until: new Date(Date.now() + DAY) });
    shows[0].status = "continuing";
    const r = await remove([FILM, SHOW]);
    expect(r.results.map((x) => x.message)).toEqual(["It is protected.", "The series hasn’t ended."]);
    expect(sent).toEqual([]);
  });

  it("skips a series that got a new file since it was listed", async () => {
    expect(await titles()).toContain("Old Show");
    episodeFiles[1].push({ dateAdded: daysAgo(2) });
    expect((await remove([SHOW])).results[0].status).toBe("skipped");
    expect(sent).toEqual([]);
  });

  it("goes on after a failure in the middle", async () => {
    fail = (u, method) => (method === "DELETE" && u.pathname === "/api/v3/series/1" ? down() : undefined);
    const r = await remove([FILM, SHOW, { kind: "movie", externalId: 200 }]);
    expect(r.results.map((x) => x.status)).toEqual(["removed", "failed", "removed"]);
    expect(r.results[1].message).toContain("That couldn’t be removed.");
  });

  it("says when it isn't known whether a title was removed", async () => {
    let broke = false;
    fail = (u, method) => {
      if (method === "DELETE") broke = true;
      return broke && u.host === "radarr.lan" ? new Error("timeout") : undefined;
    };
    expect((await remove([FILM])).results[0]).toMatchObject({ status: "unsure" });
  });

  it.each([
    ["there is none now", ""],
    ["it can't be read", undefined],
  ])("stops when there was a recycle bin and %s", async (_, value) => {
    bins.radarr = value;
    const r = await remove([FILM, SHOW]);
    expect(r.stopped).toBe(true);
    expect(r.results.map((x) => x.status)).toEqual(["skipped", "skipped"]);
    expect(sent).toEqual([]);
  });

  it("removes without a recycle bin when the dialog said there is none", async () => {
    bins.radarr = "";
    const r = await remove([FILM], { bins: { movie: false } });
    expect(r.results[0].status).toBe("removed");
  });
});
