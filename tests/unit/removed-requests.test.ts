// Requests of a title removed through Aerie: the real removal, database and route against a stubbed
// Radarr, Sonarr and Overseerr.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

const account = vi.fn();

vi.mock("@/auth", () => ({ auth: async () => ({ user: { id: "u1" } }) }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: async () => () => true }));
vi.mock("@/lib/auth/overseerrAccount", () => ({ resolveOverseerrUserId: () => account() }));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: async () => ["radarr", "sonarr", "overseerr"].map((id) => ({ id, name: id, host: `${id}.lan`, cat: "arr", active: true })),
  getServiceCredentials: async (id: string) => ({ baseUrl: `http://${id}.lan`, apiKey: "secret-key", insecureTls: false }),
  getServiceSecret: async () => "secret-key",
  getDeploymentSetting: async () => null,
}));

import { removeTitle } from "@/app/(portal)/library/actions";
import { GET } from "@/app/api/requests/earlier/route";
import { getSessionUser } from "@/lib/session";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { overseerrRequestsOf } from "@/lib/integrations/clients/overseerr-requests";
import { EARLIER_LIMIT } from "@/lib/media/earlier";
import { keepRemovedRequests } from "@/lib/media/removedRequests";
import { forgetRequestStates } from "@/lib/media/requestStatus";
import type { EarlierList } from "@/lib/media/earlierTypes";

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const SAM = { id: 8, displayName: "Sam", email: "sam@secret.example" };
const AMY = { id: 3, email: "amy@secret.example" };

/** A request as Overseerr sends it, of the movie with `tmdbId`; `days` ago it was asked for. */
const asked = (id: number, tmdbId: number, days: number, who: { id: number; displayName?: string; email?: string } = SAM) => ({
  id, tmdbId, status: 2, type: "movie", createdAt: ago(days), updatedAt: ago(days), requestedBy: who,
  media: { status: 5, tmdbId, mediaAddedAt: ago(days) },
  seasons: undefined as { seasonNumber: number }[] | undefined,
});

/** What Overseerr holds, and Radarr's movies. */
let live: ReturnType<typeof asked>[];
let movies: { id: number; tmdbId: number; title: string; path: string; hasFile: boolean }[];
let fail: (url: URL, method: string) => Response | undefined;
let series: { id: number; tvdbId: number; tmdbId: number; title: string; path: string }[];

const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
  const url = new URL(input);
  const method = init?.method ?? "GET";
  const failed = fail(url, method);
  if (failed) return failed;
  const p = url.pathname;
  if (url.host.startsWith("radarr")) {
    const one = /^\/api\/v3\/movie\/(\d+)$/.exec(p);
    if (one) {
      const found = movies.find((m) => m.id === Number(one[1]));
      if (method === "DELETE") movies = movies.filter((m) => m !== found);
      return found ? Response.json(found) : new Response(null, { status: 404 });
    }
    const id = url.searchParams.get("tmdbId");
    return p === "/api/v3/movie" ? Response.json(movies.filter((m) => !id || m.tmdbId === Number(id))) : Response.json([]);
  }
  if (url.host.startsWith("sonarr")) {
    const one = /^\/api\/v3\/series\/(\d+)$/.exec(p);
    if (one) {
      const found = series.find((m) => m.id === Number(one[1]));
      if (method === "DELETE") series = series.filter((m) => m !== found);
      return found ? Response.json(found) : new Response(null, { status: 404 });
    }
    const id = url.searchParams.get("tvdbId");
    return p === "/api/v3/series" ? Response.json(series.filter((m) => !id || m.tvdbId === Number(id))) : Response.json([]);
  }
  const show = /^\/api\/v1\/tv\/(\d+)$/.exec(p);
  if (show) {
    const tmdbId = Number(show[1]);
    return Response.json({ name: `Show ${tmdbId}`, firstAirDate: "2010-05-06", mediaInfo: { id: tmdbId, requests: live.filter((r) => r.tmdbId === tmdbId) } });
  }
  const media = /^\/api\/v1\/media\/(\d+)$/.exec(p);
  if (media) {
    // The entry's number is the title's, so its requests go with it.
    live = live.filter((r) => r.tmdbId !== Number(media[1]));
    return new Response(null, { status: 204 });
  }
  const title = /^\/api\/v1\/movie\/(\d+)$/.exec(p);
  if (title) {
    const tmdbId = Number(title[1]);
    return Response.json({ title: `Film ${tmdbId}`, releaseDate: "2001-02-03", mediaInfo: { id: tmdbId, requests: live.filter((r) => r.tmdbId === tmdbId) } });
  }
  if (p === "/api/v1/request") {
    const by = url.searchParams.get("requestedBy");
    const list = live.filter((r) => !by || r.requestedBy.id === Number(by)).sort((a, b) => b.id - a.id);
    const skip = Number(url.searchParams.get("skip"));
    return Response.json({ pageInfo: { results: list.length }, results: list.slice(skip, skip + Number(url.searchParams.get("take"))) });
  }
  return Response.json({ results: [] });
});

const signIn = (levels: SectionLevels) =>
  vi.mocked(getSessionUser).mockResolvedValue({ id: "u1", name: "Bo", role: "admin", groups: [], levels } as never);
const read = async (query = "") => {
  const res = await GET(new NextRequest(`http://x/api/requests/earlier${query}`));
  return (await res.json()) as EarlierList;
};
const ids = (list: EarlierList) => list.items.map((r) => r.id);
const stored = () => db.select().from(schema.removedRequests);

/** Put the movie in Radarr and remove it, files and all, through Aerie. */
async function remove(tmdbId: number) {
  signIn(ADMIN_LEVELS);
  movies.push({ id: tmdbId, tmdbId, title: `Film ${tmdbId}`, path: `/data/Film ${tmdbId}`, hasFile: true });
  return removeTitle({ kind: "movie", externalId: tmdbId, deleteFiles: true, exclude: false });
}

beforeAll(async () => {
  await ensureDb();
});
beforeEach(async () => {
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  account.mockResolvedValue({ id: 8, failed: false });
  live = [];
  movies = [];
  series = [];
  fail = () => undefined;
  clearTtlCache();
  forgetRequestStates();
  signIn(ADMIN_LEVELS);
  await db.delete(schema.removedRequests);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("removing a title", () => {
  it("keeps its requests without an address, and lists them as removed", async () => {
    live = [asked(1, 100, 90), asked(2, 100, 80, AMY), asked(3, 200, 70)];
    expect(await remove(100)).toEqual({ ok: true });
    expect(live.map((r) => r.id)).toEqual([3]);
    const rows = await stored();
    expect(rows.map((r) => [r.requestId, r.userId, r.userName])).toEqual([[1, 8, "Sam"], [2, 3, "amy"]]);
    expect(JSON.stringify(rows)).not.toContain("secret.example");

    // One's own holds nobody else's, whatever the address says.
    signIn({ ...NO_LEVELS, requests: "read" });
    const own = await read("?person=3");
    expect(own.items).toEqual([
      expect.objectContaining({ id: "os-3" }),
      expect.objectContaining({ id: "os-1", title: "Film 100", kind: "movie", year: 2001, tmdbId: 100, state: "removed" }),
    ]);
    expect(own.items[1]).not.toHaveProperty("askedBy");

    signIn({ ...NO_LEVELS, approvals: "read" });
    const all = await read("?scope=all");
    expect(all.items.map((r) => [r.id, r.askedBy, r.state])).toEqual([
      ["os-3", "Sam", "here"],
      ["os-2", "amy", "removed"],
      ["os-1", "Sam", "removed"],
    ]);
  });

  it("stays removed when the title is added again", async () => {
    live = [asked(1, 100, 90)];
    await remove(100);
    movies.push({ id: 100, tmdbId: 100, title: "Film 100", path: "/f", hasFile: true });
    expect((await read()).items[0]).toMatchObject({ state: "removed" });
  });

  it("filters the kept ones by person and by title", async () => {
    live = [asked(1, 100, 90), asked(2, 200, 80, AMY)];
    await remove(100);
    await remove(200);
    expect(ids(await read("?scope=all&person=3"))).toEqual(["os-2"]);
    expect(ids(await read("?scope=all&title=FILM%20100"))).toEqual(["os-1"]);
    expect(ids(await read("?title=film%20200"))).toEqual([]);
    expect(ids(await read("?title=film%20100"))).toEqual(["os-1"]);
  });

  it("drops the deleted requests from what was cached", async () => {
    live = [asked(1, 100, 90)];
    expect(await overseerrRequestsOf(8)).toHaveLength(1);
    await remove(100);
    expect(await overseerrRequestsOf(8)).toEqual([]);
  });

  it("takes the kept requests back when the media entry stays", async () => {
    live = [asked(1, 100, 90)];
    fail = (url) => (url.pathname.startsWith("/api/v1/media/") ? new Response(null, { status: 500 }) : undefined);
    expect(await remove(100)).toMatchObject({ ok: true, warning: expect.stringContaining("still lists it") });
    expect(await stored()).toEqual([]);
    expect(ids(await read("?scope=all"))).toEqual(["os-1"]);
  });

  /** Deleting answers 404; `after` is what reading the title answers from then on. */
  const notFound = (after: () => Response | undefined) => {
    let tried = false;
    fail = (url) => {
      if (url.pathname.startsWith("/api/v1/media/")) {
        tried = true;
        return new Response(null, { status: 404 });
      }
      return tried && url.pathname === "/api/v1/movie/100" ? after() : undefined;
    };
  };

  it("keeps them when the entry turns out to be gone already", async () => {
    live = [asked(1, 100, 90)];
    notFound(() => Response.json({ title: "Film 100" }));
    expect(await remove(100)).toEqual({ ok: true });
    expect(await stored()).toHaveLength(1);
  });

  it.each([
    ["is still there", () => undefined],
    ["can't be read again", () => new Response(null, { status: 500 })],
  ])("takes them back when deleting answers 404 and the entry %s", async (_, after) => {
    live = [asked(1, 100, 90)];
    notFound(after);
    expect(await remove(100)).toMatchObject({ ok: true, warning: expect.stringContaining("still lists it") });
    expect(await stored()).toEqual([]);
  });

  it("keeps a series' seasons, under its name and the year it first aired", async () => {
    series = [{ id: 5, tvdbId: 900, tmdbId: 300, title: "Show", path: "/tv/Show" }];
    live = [{ ...asked(1, 300, 90), type: "tv", seasons: [{ seasonNumber: 0 }, { seasonNumber: 1 }, { seasonNumber: 2 }] }];
    expect(await removeTitle({ kind: "series", externalId: 900, deleteFiles: true, exclude: false })).toEqual({ ok: true });
    expect(await stored()).toEqual([expect.objectContaining({ kind: "series", tmdbId: 300, title: "Show 300", year: 2010, seasons: [1, 2] })]);
    expect((await read()).items).toEqual([expect.objectContaining({ id: "os-1", kind: "series", year: 2010, seasons: [1, 2], state: "removed" })]);
  });

  it("stores nothing for a title nobody asked for", async () => {
    expect(await remove(100)).toEqual({ ok: true });
    expect(await stored()).toEqual([]);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("keeps a request that says neither who asked nor when", async () => {
    const entry = { mediaInfo: { id: 100, requests: [{ id: 1 }] } };
    expect(await keepRemovedRequests("movie", 100, "Radarr's title", entry)).toEqual([1]);
    expect(await stored()).toEqual([expect.objectContaining({ title: "Radarr's title", year: null, userId: null, userName: null, askedAt: null })]);
    expect((await read("?scope=all")).items).toEqual([expect.objectContaining({ id: "os-1", askedBy: "Someone", state: "removed" })]);
  });

  it("only logs it when they can't be taken back", async () => {
    live = [asked(1, 100, 90)];
    fail = (url) => (url.pathname.startsWith("/api/v1/media/") ? new Response(null, { status: 500 }) : undefined);
    // Deleting works until they are stored, and fails when they are to be taken back.
    const real = db.delete.bind(db);
    let calls = 0;
    vi.spyOn(db, "delete").mockImplementation((table) => {
      if (table === schema.removedRequests && ++calls > 1) throw new Error("locked");
      return real(table);
    });
    expect(await remove(100)).toMatchObject({ ok: true, warning: expect.stringContaining("still lists it") });
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("not taken back: locked"));
  });

  it("lists what Overseerr has when the kept ones can't be read", async () => {
    live = [asked(1, 100, 90)];
    vi.spyOn(db, "select").mockImplementation(() => {
      throw new Error("no such table");
    });
    expect(ids(await read("?scope=all"))).toEqual(["os-1"]);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("removed ones not read"));
  });

  it("removes the title all the same when the requests can't be read", async () => {
    fail = (url) => (url.pathname === "/api/v1/movie/100" ? Response.json({ mediaInfo: { id: 100 } }) : undefined);
    expect(await remove(100)).toEqual({ ok: true });
    expect(movies).toEqual([]);
    expect(await stored()).toEqual([]);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("requests not kept"));
  });

  it("removes the title all the same when they can't be stored", async () => {
    live = [asked(1, 100, 90)];
    vi.spyOn(db, "batch").mockRejectedValueOnce(new Error("disk full"));
    expect(await remove(100)).toEqual({ ok: true });
    expect(live).toEqual([]);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("disk full"));
  });
});

describe("paging over both", () => {
  /** Every id of everyone's list, read page by page. */
  async function pages(query = "?scope=all") {
    const out: string[][] = [];
    let list = await read(query);
    for (;;) {
      out.push(ids(list));
      if (list.next === undefined || out.length > 9) return out;
      list = await read(`${query}&from=${list.next}&removedFrom=${list.nextRemoved ?? 0}`);
    }
  }
  /** `n` requests, the higher number asked later, and the list they make. */
  const many = (n: number, tmdbId: (i: number) => number) => Array.from({ length: n }, (_, i) => asked(n - i, tmdbId(i), 40 + i));
  const expected = (n: number) => Array.from({ length: n }, (_, i) => `os-${n - i}`);

  it("merges by the date asked for, across the page boundary, each once", async () => {
    // Every other one belongs to the removed title.
    live = many(EARLIER_LIMIT * 2 + 3, (i) => (i % 2 ? 100 : 200));
    await remove(100);
    const found = await pages();
    expect(found.map((p) => p.length)).toEqual([EARLIER_LIMIT, EARLIER_LIMIT, 3]);
    expect(found.flat()).toEqual(expected(EARLIER_LIMIT * 2 + 3));
  });

  it("goes on into the kept ones when Overseerr has no more, and into Overseerr after them", async () => {
    const total = EARLIER_LIMIT + 5;
    // All kept ones newer than all others, then the reverse.
    for (const kept of [(i: number) => i < total, (i: number) => i >= 4]) {
      await db.delete(schema.removedRequests);
      clearTtlCache();
      live = many(total + 4, (i) => (kept(i) ? 100 : 200));
      await remove(100);
      expect((await pages()).flat()).toEqual(expected(total + 4));
    }
  });

  it("pages a title filter over kept ones alone", async () => {
    live = many(EARLIER_LIMIT + 2, () => 100);
    await remove(100);
    const found = await pages("?scope=all&title=film%20100");
    expect(found.map((p) => p.length)).toEqual([EARLIER_LIMIT, 2]);
    expect(found.flat()).toEqual(expected(EARLIER_LIMIT + 2));
  });

  it("loses and repeats none when the request numbers don't follow the dates", async () => {
    // The highest number is the oldest, the next one the newest.
    const n = EARLIER_LIMIT + 1;
    const odd = [asked(n, 200, 500), asked(n - 1, 200, 1), ...Array.from({ length: n - 2 }, (_, i) => asked(n - 2 - i, 200, 40 + i * 2))];
    live = [...odd, asked(n + 1, 100, 45), asked(n + 2, 100, 600)];
    await remove(100);
    const found = (await pages()).flat();
    expect([...found].sort()).toEqual(expected(n + 2).sort());
  });
});
