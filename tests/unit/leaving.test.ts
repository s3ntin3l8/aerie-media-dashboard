// "Leaving soon" and "Please keep": the real actions, route, job and removal against a stubbed
// fetch and a real database. Only the clock and the sending of notifications are faked.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn(async () => () => true) }));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(),
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `http://${id}.lan`, apiKey: "secret-key", insecureTls: false })),
  getServiceSecret: vi.fn(),
  getDeploymentSetting: vi.fn(async () => null),
}));
const notify = vi.hoisted(() => vi.fn());
vi.mock("@/lib/notifications/send", () => ({ notify }));

import { keepTitle } from "@/app/(portal)/library/leaving-actions";
import { removeTitle } from "@/app/(portal)/library/actions";
import { markLeaving, removeUnwatched, unmarkLeaving } from "@/app/(portal)/library/space/actions";
import { GET as LIST } from "@/app/api/library/leaving/route";
import { GET as FACTS } from "@/app/api/media/remove-info/route";
import { GET as UNWATCHED } from "@/app/api/library/unwatched/route";
import { auth } from "@/auth";
import { leavingJob, SETTLE_MS } from "@/lib/background/leaving";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { keepFor, addLeaving } from "@/lib/media/leaving";
import type { LeavingList } from "@/lib/media/leavingTypes";
import type { RemoveInfo } from "@/lib/media/removeTypes";
import type { UnwatchedPage } from "@/lib/media/unwatchedTypes";
import { getSessionUser } from "@/lib/session";

const ADMIN = "admin@example.test";
const BO = "bo@example.test";
const CY = "cy@example.test";

const signIn = (id: string, levels: Partial<SectionLevels>, role: "admin" | "user" = "user") =>
  vi.mocked(getSessionUser).mockResolvedValue({ id, name: id, email: id, role, groups: [], levels: { ...NO_LEVELS, ...levels } } as never);
const asAdmin = () => signIn(ADMIN, ADMIN_LEVELS, "admin");
const asFriend = (id = BO) => signIn(id, { library: "read", requests: "write" });

const DAY = 86_400_000;
const START = Date.parse("2027-01-01T12:00:00Z");
const pass = (days: number) => vi.setSystemTime(Date.now() + days * DAY);
const ago = (days: number) => new Date(START - days * DAY).toISOString();

interface Rec { id: number; tmdbId: number; title: string; year: number; added: string; sizeOnDisk?: number; movieFile?: { dateAdded: string } }
const movie = (id: number, title: string): Rec => ({ id, tmdbId: id * 100, title, year: 2020, added: ago(800), sizeOnDisk: 5000 + id, movieFile: { dateAdded: ago(700) } });

let movies: Rec[];
let plays: { title: string; year: number; date: number }[];
let requests: object[];
let historyDown: boolean;
let deleteFails: boolean;
const deleted: string[] = [];

const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
  const url = new URL(input);
  const method = init?.method ?? "GET";
  const host = url.host.split(".")[0];
  const p = url.pathname;
  if (p === "/api/v2") {
    if (historyDown) return Response.json({}, { status: 500 });
    const cmd = url.searchParams.get("cmd");
    const type = url.searchParams.get("media_type");
    const rows = type === "movie" ? plays : [];
    const data =
      cmd === "get_activity" ? { sessions: [] }
      : cmd === "get_users" ? [{ user_id: 1, is_active: 1, keep_history: 1 }]
      : cmd === "get_libraries_table" ? { data: [{ section_id: 1, keep_history: 1 }] }
      : cmd === "get_libraries" ? [{ section_id: 1, section_type: "movie" }]
      : cmd === "get_history" ? (type ? { data: rows, recordsFiltered: rows.length } : { data: [{ date: (START - 900 * DAY) / 1000 }] })
      : { data: movies.map((r) => ({ title: r.title, year: r.year, last_played: "" })) };
    return Response.json({ response: { result: "success", data } });
  }
  if (host === "overseerr") {
    if (p === "/api/v1/request") return Response.json({ pageInfo: { results: requests.length }, results: requests });
    if (p === "/api/v1/issue") return Response.json({ pageInfo: { results: 0 }, results: [] });
    if (p === "/api/v1/user") return Response.json({ pageInfo: { results: 2 }, results: [{ id: 1, email: BO }, { id: 2, email: CY }] });
    if (p.startsWith("/api/v1/media/")) return new Response(null, { status: 204 });
    return Response.json({});
  }
  if (p === "/api/v3/config/mediamanagement") return Response.json({ recycleBin: "/bin" });
  if (p === "/api/v3/queue") return Response.json({ records: [], totalRecords: 0 });
  const one = /^\/api\/v3\/movie\/(\d+)$/.exec(p);
  if (one) {
    const found = movies.find((r) => r.id === Number(one[1]));
    if (!found) return new Response(null, { status: 404 });
    if (method === "DELETE") {
      if (deleteFails) return Response.json({ message: "no" }, { status: 500 });
      movies.splice(movies.indexOf(found), 1);
      deleted.push(found.title);
      return Response.json({});
    }
    return Response.json(found);
  }
  const id = url.searchParams.get("tmdbId");
  if (p === "/api/v3/movie") return Response.json(id ? movies.filter((r) => r.tmdbId === Number(id)) : movies);
  return new Response(null, { status: 404 });
});

const film = { kind: "movie", externalId: 100 } as const;
const other = { kind: "movie", externalId: 200 } as const;
const list = async (mine = false) => {
  const res = await LIST(new NextRequest(`http://app/api/library/leaving${mine ? "?mine=1" : ""}`));
  return { code: res.status, body: (await res.json()) as LeavingList };
};
const listed = async () => (await list()).body.items.map((t) => t.title);
const tab = async () => (await (await UNWATCHED(new NextRequest("http://app/api/library/unwatched"))).json()) as UnwatchedPage;
const rows = () => db.select().from(schema.leavingTitles);
const kept = () => db.select().from(schema.keptTitles);
const log = async () => (await db.select().from(schema.actionLog)).map((r) => [r.userId, r.action, r.target]);
const job = () => leavingJob.run(new AbortController().signal);
const mark = async (...refs: (typeof film | typeof other)[]) => {
  asAdmin();
  return markLeaving([...refs]);
};

beforeAll(async () => {
  await ensureDb();
  for (const [id, name] of [[ADMIN, "Ada"], [BO, "Bo"], [CY, "cy@example.test"]]) {
    await db.insert(schema.users).values({ id, name, email: id, role: id === ADMIN ? "admin" : "user", groups: ["friends"], createdAt: new Date() } as never).onConflictDoNothing();
  }
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.mocked(getServiceConfigs).mockResolvedValue(
    ["radarr", "overseerr", "tautulli"].map((id) => ({ id, name: id, host: `${id}.lan`, cat: "automation", active: true })) as never,
  );
  vi.mocked(getServiceSecret).mockResolvedValue("secret-key");
  vi.mocked(auth).mockResolvedValue({ user: { id: ADMIN } } as never);
  notify.mockReset().mockResolvedValue({ sent: 1 });
  movies = [movie(1, "Film"), movie(2, "Other")];
  plays = [];
  requests = [];
  historyDown = false;
  deleteFails = false;
  deleted.length = 0;
  clearTtlCache();
  for (const table of [schema.leavingTitles, schema.keptTitles, schema.actionLog, schema.backgroundState, schema.replacements]) await db.delete(table);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("marking", () => {
  it("lists a marked title for 14 days, records who did it, and keeps it in the tab", async () => {
    expect(await mark(film)).toEqual({ ok: true, results: [{ ...film, status: "marked" }] });
    expect((await rows())[0]).toMatchObject({ markedBy: ADMIN, until: new Date(START + 14 * DAY) });
    expect(await log()).toEqual([[ADMIN, "Mark as leaving soon", "Film"]]);
    asFriend();
    const { body } = await list();
    expect(Object.keys(body.items[0]).sort()).toEqual(["externalId", "kind", "title", "tmdbId", "until", "year"]);
    pass(13.9);
    expect(await listed()).toEqual(["Film"]);
    pass(0.2);
    expect(await listed()).toEqual([]);
    asAdmin();
    clearTtlCache();
    expect((await tab()).items.find((t) => t.title === "Film")?.leaving).toMatchObject({ expired: true });
    expect(deleted).toEqual([]);
    // Such a title can be marked again.
    expect(await mark(film)).toMatchObject({ results: [{ status: "marked" }] });
    expect(await listed()).toEqual(["Film"]);
  });

  it("skips, with the reason, what is marked, protected or no longer suggested", async () => {
    await mark(film);
    await db.insert(schema.keptTitles).values({ ...other, title: "Other", userId: BO, keptAt: new Date(), until: new Date(START + DAY) });
    expect(await mark(film, other, { kind: "movie", externalId: 999 } as never)).toMatchObject({
      results: [
        { status: "skipped", message: "It is already marked." },
        { status: "skipped", message: "It is protected." },
        { status: "skipped", message: "It is no longer in the library." },
      ],
    });
    // A protection written between the judging and the writing wins.
    expect(await addLeaving(other, "Other", ADMIN)).toBe(false);
  });

  it("can be taken off again, and that is recorded", async () => {
    await mark(film);
    expect(await unmarkLeaving(film)).toEqual({ ok: true });
    expect(await unmarkLeaving(film)).toEqual({ ok: true });
    expect(await rows()).toEqual([]);
    expect((await log()).map((l) => l[1])).toEqual(["Mark as leaving soon", "Take off leaving soon"]);
  });

  it("shows a marked title that is no longer suggested, so it can be taken off", async () => {
    await mark(film);
    requests = [{ id: 1, status: 1, type: "movie", media: { tmdbId: 100 }, requestedBy: { id: 1 } }];
    clearTtlCache();
    const page = await tab();
    expect(page.items.map((t) => t.title)).toEqual(["Other"]);
    expect(page.marked).toMatchObject([{ title: "Film", expired: false }]);
    movies = [movie(2, "Other")];
    clearTtlCache();
    expect((await tab()).marked).toBeUndefined();
    expect(await listed()).toEqual([]);
  });

  it("needs `library` write", async () => {
    asFriend();
    expect(await markLeaving([film])).toMatchObject({ ok: false });
    expect(await unmarkLeaving(film)).toMatchObject({ ok: false });
    expect(await rows()).toEqual([]);
  });
});

describe("the list", () => {
  it("needs `library` read, and `requests` read for one's own", async () => {
    signIn(BO, { requests: "write" });
    expect((await list()).code).toBe(403);
    signIn(BO, { library: "read" });
    expect((await list()).code).toBe(200);
    expect((await list(true)).code).toBe(403);
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await list()).code).toBe(401);
  });

  it("gives the count only to who may ask to keep, and one's own only what they asked for", async () => {
    requests = [{ id: 1, status: 2, type: "movie", createdAt: "2024-05-01T00:00:00Z", media: { tmdbId: 100, status: 5 }, requestedBy: { id: 1 } }];
    await mark(film, other);
    signIn(BO, { library: "read", requests: "read" });
    expect((await list()).body.keepLeft).toBeUndefined();
    expect((await list(true)).body.items).toMatchObject([{ title: "Film", askedAt: "2024-05-01T00:00:00Z" }]);
    asFriend();
    expect((await list()).body.keepLeft).toBe(10);
    asFriend(CY);
    expect((await list(true)).body.items).toEqual([]);
    // Someone who sees everyone's requests still gets only their own here.
    asAdmin();
    expect((await list(true)).body.items).toEqual([]);
  });
});

describe("Please keep", () => {
  it("takes the title off the list and protects it for 12 months", async () => {
    await mark(film);
    asFriend();
    expect(await keepTitle(film)).toEqual({ ok: true, until: "2028-01-01T12:00:00.000Z", left: 9 });
    expect(await rows()).toEqual([]);
    expect(await kept()).toMatchObject([{ userId: BO, title: "Film" }]);
    expect(await mark(film)).toMatchObject({ results: [{ status: "skipped" }] });
    expect((await tab()).items.map((t) => t.title)).toEqual(["Other"]);
  });

  it("records it in the operations log, for someone who may only look at the library", async () => {
    await mark(film);
    asFriend();
    await keepTitle(film);
    expect((await log()).at(-1)).toEqual([BO, "Keep title", "Film"]);
  });

  it("records a keep that is refused as failed", async () => {
    await mark(film);
    asFriend();
    for (let i = 0; i < 10; i++) await db.insert(schema.keptTitles).values({ kind: "movie", externalId: 500 + i, title: "x", userId: BO, keptAt: new Date(), until: new Date(START + DAY) });
    expect(await keepTitle(film)).toMatchObject({ ok: false, message: expect.stringContaining("10 titles") });
    const [entry] = (await db.select().from(schema.actionLog)).filter((r) => r.action === "Keep title");
    expect(entry).toMatchObject({ ok: false, serviceId: "Aerie", target: "Film" });
  });

  it("works only for a title that is on the list right now, and for who may ask", async () => {
    asFriend();
    expect(await keepTitle(film)).toMatchObject({ ok: false });
    await mark(film);
    signIn(BO, { library: "read", requests: "read" });
    expect(await keepTitle(film)).toMatchObject({ ok: false, message: "You may not ask to keep titles." });
    signIn(BO, { requests: "write" });
    expect(await keepTitle(film)).toMatchObject({ ok: false });
    asFriend();
    pass(15);
    expect(await keepTitle(film)).toEqual({ ok: false, message: "This title is no longer on the list." });
    expect(await kept()).toEqual([]);
  });

  it("stops at 10, also for two clicks at once; an expired protection doesn't count and is replaced", async () => {
    const until = (d: number) => new Date(START + d * DAY);
    for (let i = 0; i < 9; i++) await db.insert(schema.keptTitles).values({ kind: "movie", externalId: 500 + i, title: "x", userId: BO, keptAt: new Date(), until: until(1) });
    await db.insert(schema.keptTitles).values({ kind: "movie", externalId: 600, title: "old", userId: BO, keptAt: new Date(), until: until(-1) });
    await db.insert(schema.keptTitles).values({ ...film, title: "Film", userId: CY, keptAt: new Date(), until: until(-1) });
    await db.insert(schema.leavingTitles).values([film, other].map((r) => ({ ...r, title: "t", markedBy: ADMIN, markedAt: new Date(), until: until(14) })));
    const both = await Promise.all([keepFor(BO, film), keepFor(BO, other)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.find((r) => !r.ok)).toEqual({ ok: false, why: "limit" });
    expect((await kept()).filter((r) => r.userId === BO && r.until > new Date())).toHaveLength(10);
    expect(await rows()).toHaveLength(1);
    asFriend();
    const left = (await rows())[0];
    expect(await keepTitle({ kind: left.kind, externalId: left.externalId })).toMatchObject({ ok: false, message: expect.stringContaining("10 titles") });
  });

  it("never takes over the first person's protection", async () => {
    await mark(film);
    const both = await Promise.all([keepFor(BO, film), keepFor(CY, film)]);
    expect(both.map((r) => r.ok)).toEqual([true, false]);
    expect(await kept()).toMatchObject([{ userId: BO }]);
  });
});

describe("removing", () => {
  const protect = async (id = BO) => {
    await db.insert(schema.keptTitles).values({ ...film, title: "Film", userId: id, keptAt: new Date(), until: new Date(START + 100 * DAY) });
  };
  const facts = async () => (await (await FACTS(new NextRequest("http://app/api/media/remove-info?kind=movie&id=100"))).json()) as RemoveInfo;
  const remove = (confirmKept?: string) => removeTitle({ ...film, deleteFiles: true, exclude: false, confirmKept });

  it("asks once more for a protected title, naming the person, never an address", async () => {
    await protect(CY);
    asAdmin();
    expect((await facts()).kept).toMatchObject({ name: "Someone", until: new Date(START + 100 * DAY).toISOString() });
    expect(JSON.stringify(await facts())).not.toContain(CY);
  });

  it("refuses without the confirmation of this very protection, then removes and tells the person", async () => {
    asAdmin();
    const before = await facts();
    expect(before.kept).toBeUndefined();
    await protect();
    // Protected after the dialog opened.
    expect(await remove()).toMatchObject({ ok: false, message: expect.stringContaining("asked to keep") });
    const token = (await facts()).kept!.token;
    // Belongs to someone else than the one confirmed.
    await db.delete(schema.keptTitles);
    await protect(CY);
    expect(await remove(token)).toMatchObject({ ok: false });
    expect(deleted).toEqual([]);
    expect(await remove((await facts()).kept!.token)).toMatchObject({ ok: true });
    expect(deleted).toEqual(["Film"]);
    expect(await kept()).toEqual([]);
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ userIds: [CY], kind: "requests", body: expect.stringContaining("Film") }));
  });

  it("takes the title off the list after a removal, and leaves it there when the removal fails", async () => {
    await mark(film);
    deleteFails = true;
    expect(await remove()).toMatchObject({ ok: false });
    expect(await rows()).toHaveLength(1);
    deleteFails = false;
    expect(await remove()).toMatchObject({ ok: true });
    expect(await rows()).toEqual([]);
    expect(notify).not.toHaveBeenCalled();
  });

  it("doesn't remove a protected title from the unwatched list", async () => {
    await protect();
    asAdmin();
    const result = await removeUnwatched({ titles: [film], bins: { movie: true } });
    expect(result).toMatchObject({ results: [{ status: "skipped", message: "It is protected." }] });
    expect(deleted).toEqual([]);
  });
});

describe("the background job", () => {
  const play = (days: number) => ({ title: "Film", year: 2020, date: Math.floor((START + days * DAY) / 1000) });

  it("takes off what was played after it was marked, not what was played before", async () => {
    plays = [play(-500), { ...play(-500), title: "Other" }];
    await db.insert(schema.leavingTitles).values([film, other].map((r) => ({ ...r, title: r.externalId === 100 ? "Film" : "Other", markedBy: ADMIN, markedAt: new Date(), until: new Date(START + 14 * DAY) })));
    await job();
    expect(await rows()).toHaveLength(2);
    plays = [play(0.5)];
    pass(1);
    // The history's cache has run out.
    clearTtlCache();
    await job();
    expect((await rows()).map((r) => r.externalId)).toEqual([200]);
  });

  it("changes nothing with an unreadable history, and looks no more often than the history is cached", async () => {
    await mark(film);
    historyDown = true;
    clearTtlCache();
    pass(1);
    await job();
    expect(await rows()).toHaveLength(1);
    historyDown = false;
    plays = [play(0.5)];
    clearTtlCache();
    await job();
    expect(await rows()).toHaveLength(1);
    pass(0.05);
    await job();
    expect(await rows()).toEqual([]);
  });

  it("tells who asked once a day, not the person who marked, and a later title the next day", async () => {
    requests = [
      { id: 1, status: 2, type: "movie", media: { tmdbId: 100, status: 5 }, requestedBy: { id: 1 } },
      { id: 2, status: 2, type: "movie", media: { tmdbId: 200, status: 5 }, requestedBy: { id: 1 } },
    ];
    await mark(film);
    await job();
    expect(notify).not.toHaveBeenCalled();
    vi.setSystemTime(Date.now() + SETTLE_MS);
    await job();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ userIds: [BO], kind: "requests", title: "Leaving soon", body: "Film could leave after 15 January." }));
    await mark(other);
    pass(0.1);
    await job();
    expect(notify).toHaveBeenCalledTimes(1);
    pass(1);
    await job();
    expect(notify).toHaveBeenCalledTimes(2);
    expect(notify.mock.calls[1][0].body).toContain("Other");
    pass(1);
    await job();
    expect(notify).toHaveBeenCalledTimes(2);
  });
});
