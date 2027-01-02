// GET /api/requests/earlier, through to what Overseerr is asked.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const auth = vi.fn();
const session = vi.fn();
const account = vi.fn();
const json = vi.fn();
let filled = 0;
const users = vi.fn();
const stored = { decisions: [] as object[], people: [] as object[] };
const movies = new Map<number, { hasFile: boolean; fileAdded?: string }>();
const facts = vi.hoisted(() => ({ movies: true, series: null as null | object[] }));
const downloads = vi.fn();
const removed = vi.fn();

vi.mock("@/auth", () => ({ auth: () => auth() }));
vi.mock("@/lib/session", () => ({ getSessionUser: () => session() }));
vi.mock("@/lib/db/client", () => ({
  db: { select: () => ({ from: (t: { name: string }) => ({ where: async () => (t.name === "users" ? stored.people : stored.decisions) }) }) },
  schema: { requestDecisions: { name: "decisions" }, users: { name: "users" } },
}));
vi.mock("@/lib/db/bootstrap", () => ({ ensureDb: vi.fn() }));
vi.mock("drizzle-orm", () => ({ inArray: vi.fn() }));
// Those Overseerr no longer has: removed-requests.test.ts.
vi.mock("@/lib/media/removedRequests", () => ({ removedRequestsOf: () => removed() }));
vi.mock("@/lib/media/downloads", () => ({ getDownloads: () => downloads() }));
vi.mock("@/lib/auth/overseerrAccount", () => ({ resolveOverseerrUserId: () => account() }));
vi.mock("@/lib/integrations/registry", () => ({ getServiceSecret: async () => "key" }));
vi.mock("@/lib/integrations/serviceClient", () => ({ serviceClient: async () => ({ baseUrl: "http://o", apiKey: "k", json: (url: string) => json(url) }) }));
vi.mock("@/lib/integrations/clients", () => ({
  overseerrUsers: () => users(),
  overseerrFillDetails: async (list: { id: string; tmdbId?: number }[]) => (filled += list.length, list).map((r) => ({ ...r, title: `Film ${r.tmdbId}`, art: "/api/artwork?svc=overseerr&ref=%2Fp.jpg" })),
}));
vi.mock("@/lib/media/requestFacts", () => ({ movieFacts: async () => (facts.movies ? movies : null), seriesFacts: async () => facts.series }));
vi.mock("@/lib/media/seriesIds", () => ({ tmdbSeries: vi.fn(), withSeriesIds: async (l: unknown) => l }));

import { GET } from "@/app/api/requests/earlier/route";
import { overseerrRequestsOf } from "@/lib/integrations/clients/overseerr-requests";
import { EARLIER_LIMIT, EARLIER_MAX_PAGES, EARLIER_PAGE } from "@/lib/media/earlier";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { forgetRequestStates } from "@/lib/media/requestStatus";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
/** A request as Overseerr sends it. 2 approved, 3 declined; media 5 is available. */
const raw = (id: number, userId: number | null, { status = 2, media = 5, days = 60, name = "Sam" } = {}) => ({
  id, status, type: "movie", createdAt: ago(days), updatedAt: ago(days),
  requestedBy: userId == null ? null : { id: userId, displayName: name, email: "sam@secret.example" },
  media: { status: media, tmdbId: id, ...(media === 5 ? { mediaAddedAt: ago(days) } : {}) },
});

let all: ReturnType<typeof raw>[] = [];
function serve(url: string) {
  const q = new URL(url).searchParams;
  const by = q.get("requestedBy");
  const list = all.filter((r) => !by || r.requestedBy?.id === Number(by));
  const skip = Number(q.get("skip"));
  return { pageInfo: { results: list.length }, results: list.slice(skip, skip + Number(q.get("take"))) };
}

const queue = (items: object[] = [], ok = true) => ({ items, sources: [{ id: "radarr", ok }, { id: "sonarr", ok }], importedToday: 0 });
const downloading = (tmdbId: number) => ({ serviceId: "radarr", tmdbId, state: "downloading", sizeBytes: 100, leftBytes: 38, etaSec: 60 });

const member = { id: "m", role: "user", levels: { ...NO_LEVELS, requests: "read" } };
const approver = { id: "a", role: "user", levels: { ...NO_LEVELS, approvals: "read" } };
const call = async (query = "") => {
  const res = await GET(new NextRequest(`http://x/api/requests/earlier${query}`));
  return { status: res.status, cache: res.headers.get("Cache-Control"), body: await res.json() };
};
const ids = (body: { items: { id: string }[] }) => body.items.map((r) => r.id);

beforeEach(() => {
  vi.clearAllMocks();
  clearTtlCache();
  filled = 0;
  forgetRequestStates();
  movies.clear();
  stored.decisions = [];
  stored.people = [];
  auth.mockResolvedValue({ user: {} });
  session.mockResolvedValue(member);
  account.mockResolvedValue({ id: 8, failed: false });
  users.mockResolvedValue([{ id: 8, displayName: "Zed" }, { id: 3, email: "amy@secret.example" }]);
  json.mockImplementation(serve);
  all = [];
  facts.movies = true;
  facts.series = null;
  removed.mockResolvedValue([]);
  downloads.mockResolvedValue(queue());
});

describe("who may read it", () => {
  it("needs a session and the level for what is asked", async () => {
    auth.mockResolvedValueOnce(null);
    expect((await call()).status).toBe(401);
    session.mockResolvedValue({ ...member, levels: NO_LEVELS });
    expect((await call()).status).toBe(403);
    session.mockResolvedValue(member);
    expect((await call("?scope=all")).status).toBe(403);
    session.mockResolvedValue(approver);
    expect((await call()).status).toBe(403);
    expect(json).not.toHaveBeenCalled();
  });
});

describe("one's own", () => {
  it("is what the current list leaves out, and nobody else's whatever the address says", async () => {
    all = [raw(1, 8, { days: 2 }), raw(2, 8, { days: 60 }), raw(3, 3, { days: 60 }), raw(4, 8, { status: 1, media: 2, days: 90 }), raw(5, 8, { media: 3, days: 90 })];
    const { body, cache } = await call("?person=3");
    expect(ids(body)).toEqual(["os-2"]);
    expect(body.items[0]).toMatchObject({ title: "Film 2", state: "here" });
    expect(body.items[0]).not.toHaveProperty("askedBy");
    expect(body.people).toBeUndefined();
    expect(cache).toContain("no-store");
    expect(json.mock.calls[0][0]).toContain("requestedBy=8");
  });

  it("gives a declined request its reason, without an address typed into it, and no name of who decided", async () => {
    all = [raw(2, 8, { status: 3, media: 1 })];
    stored.decisions = [{ requestId: 2, decision: "declined", reason: "Ask kim@secret.example", at: new Date(ago(50)), by: "k" }];
    stored.people = [{ id: "k", name: "Kim" }];
    const { body } = await call();
    expect(body.items[0]).toMatchObject({ state: "declined", reason: "Ask …" });
    expect(JSON.stringify(body)).not.toContain("secret.example");
    expect(body.items[0]).not.toHaveProperty("decidedBy");
  });

  it("holds a title that was removed, and not one whose file is still there", async () => {
    all = [raw(1, 8, { status: 5, media: 1, days: 2 }), raw(2, 8, { status: 5, media: 7, days: 2 })];
    movies.set(2, { hasFile: true });
    const { body } = await call();
    expect(body.items).toEqual([expect.objectContaining({ id: "os-1", state: "removed" })]);
  });

  it("says when no account is linked or nothing can be read", async () => {
    account.mockResolvedValue({ failed: false });
    expect((await call()).body).toMatchObject({ ok: true, linked: false, items: [] });
    account.mockResolvedValue({ failed: true });
    expect((await call()).body.ok).toBe(false);
    account.mockResolvedValue({ id: 8, failed: false });
    json.mockRejectedValue(new Error("down"));
    expect((await call()).body.ok).toBe(false);
  });
});

describe("everyone's", () => {
  beforeEach(() => session.mockResolvedValue({ ...approver, role: "admin", levels: ADMIN_LEVELS }));

  it("lists decided requests with who asked and who decided, and no address", async () => {
    all = [raw(1, 3, { days: 1, name: "amy@secret.example" }), raw(2, 8, { status: 1, media: 2 }), raw(3, 9, { media: 3, days: 61 })];
    stored.decisions = [
      { requestId: 1, decision: "approved", reason: null, at: new Date(), by: "k@secret.example" },
      // Decided again elsewhere since: this row no longer says anything.
      { requestId: 3, decision: "declined", reason: "old", at: new Date(), by: "k@secret.example" },
    ];
    stored.people = [{ id: "k@secret.example", name: "kim@secret.example" }];
    const { body } = await call("?scope=all");
    expect(body.items).toEqual([
      expect.objectContaining({ id: "os-1", state: "here", askedBy: "amy", decidedBy: "kim" }),
      expect.objectContaining({ id: "os-3", state: "approved", askedBy: "Sam" }),
    ]);
    expect(body.items[1]).not.toHaveProperty("decidedBy");
    expect(body.items[1].reason).toBeUndefined();
    expect(body.people).toEqual([{ id: 3, name: "amy" }, { id: 8, name: "Zed" }]);
    expect(JSON.stringify(body)).not.toContain("@secret");
  });

  it("copes with a person who no longer exists", async () => {
    all = [raw(1, null)];
    stored.decisions = [{ requestId: 1, decision: "approved", reason: null, at: new Date(), by: "gone" }];
    const { body } = await call("?scope=all");
    expect(body.items[0]).toMatchObject({ askedBy: "Someone" });
    expect(body.items[0]).not.toHaveProperty("decidedBy");
    expect((await call("?scope=all&person=99")).body.items).toEqual([]);
  });

  it("filters by person and by title", async () => {
    all = [raw(11, 3), raw(12, 8), raw(21, 3)];
    expect(ids((await call("?scope=all&person=3")).body)).toEqual(["os-11", "os-21"]);
    expect(ids((await call("?scope=all&title=FILM%202")).body)).toEqual(["os-21"]);
  });

  it("gives a member who approves neutral artwork", async () => {
    session.mockResolvedValue(approver);
    all = [raw(1, 3)];
    expect((await call("?scope=all")).body.items[0].art).not.toContain("overseerr");
  });
});

describe("paging", () => {
  beforeEach(() => session.mockResolvedValue({ ...approver, levels: ADMIN_LEVELS }));

  it("answers a page at a time and continues where it stopped", async () => {
    all = Array.from({ length: EARLIER_LIMIT + 5 }, (_, i) => raw(i + 1, 3));
    const first = (await call("?scope=all")).body;
    expect(first.items).toHaveLength(EARLIER_LIMIT);
    expect(first.next).toBe(EARLIER_LIMIT);
    const second = (await call(`?scope=all&from=${first.next}`)).body;
    expect(ids(second)).toEqual(["os-26", "os-27", "os-28", "os-29", "os-30"]);
    expect(second.next).toBeUndefined();
    expect(second.people).toBeUndefined();
  });

  it("reads only so far for a title, and says where to read on", async () => {
    const read = EARLIER_PAGE * EARLIER_MAX_PAGES;
    all = Array.from({ length: read + 1 }, (_, i) => raw(i + 1, 3));
    const first = (await call("?scope=all&title=nothing")).body;
    expect(first).toMatchObject({ items: [], next: read });
    expect(json).toHaveBeenCalledTimes(EARLIER_MAX_PAGES);
    expect((await call(`?scope=all&title=film%20${read + 1}&from=${read}`)).body.items).toHaveLength(1);
  });

  it("reads no more titles than the answer takes", async () => {
    all = Array.from({ length: EARLIER_PAGE }, (_, i) => raw(i + 1, 3));
    const first = (await call("?scope=all&title=film")).body;
    expect(first.items).toHaveLength(EARLIER_LIMIT);
    expect(first.next).toBe(EARLIER_LIMIT);
    expect(filled).toBeLessThan(EARLIER_PAGE);
  });

  it("keeps what it found when a later page fails", async () => {
    all = Array.from({ length: EARLIER_PAGE + 1 }, (_, i) => raw(i + 1, 3));
    json.mockImplementationOnce(serve).mockRejectedValue(new Error("down"));
    const { body } = await call(`?scope=all&title=film%201`);
    expect(body.ok).toBe(true);
    expect(body.items.length).toBeGreaterThan(0);
    expect(body.next).toBe(EARLIER_PAGE);
  });
});

describe("all of one person's requests, for the current list", () => {
  it("reads every page and keeps only theirs", async () => {
    all = [...Array.from({ length: 101 }, (_, i) => raw(i + 1, 8, { days: 2 })), raw(500, 3)];
    // An Overseerr that ignored the filter.
    json.mockImplementation((url: string) => serve(url.replace(/&requestedBy=\d+/, "")));
    const found = await overseerrRequestsOf(8);
    expect(found).toHaveLength(101);
    expect(found[0]).toMatchObject({ id: "os-1", title: "Request 1", status: "available", user: "8" });
    expect(json).toHaveBeenCalledTimes(2);
    // The next poll doesn't read it all again.
    await overseerrRequestsOf(8);
    expect(json).toHaveBeenCalledTimes(2);
  });
});

describe("where everyone's stand", () => {
  beforeEach(() => session.mockResolvedValue({ ...approver, levels: ADMIN_LEVELS }));
  const NOT_HERE = { media: 3, days: 60 };
  /** Every page of an answer, read on as the browser does. */
  const everyPage = async (query: string) => {
    const found: string[] = [];
    let place = "";
    for (let i = 0; i < 20; i++) {
      const { body } = await call(`${query}${place}`);
      found.push(...ids(body));
      if (body.next === undefined) return found;
      place = `&from=${body.next}${body.nextRemoved ? `&removedFrom=${body.nextRemoved}` : ""}`;
    }
    throw new Error("no end");
  };

  /** 40 of each: on the way, ready, declined; and a removed one. Two people, a second apart. */
  const mixed = () =>
    Array.from({ length: 121 }, (_, i) => {
      const id = i + 1;
      const who = id % 2 ? 3 : 8;
      if (id === 121) return raw(id, who, { status: 5, media: 7, days: 61 });
      return raw(id, who, [{ ...NOT_HERE }, { media: 5, days: 60 }, { status: 3, media: 1, days: 60 }][i % 3]);
    });
  const numbers = (keep: (id: number) => boolean) => Array.from({ length: 120 }, (_, i) => i + 1).filter(keep).map((id) => `os-${id}`);

  it("reads each status across pages, none skipped or repeated, and the removed ones only under all", async () => {
    all = mixed();
    removed.mockResolvedValue([{ id: "os-900", title: "Stored", kind: "movie", year: 2020, user: "3", status: "approved", createdAt: ago(1), tmdbId: 900 }]);
    expect(await everyPage("?scope=all&status=way")).toEqual(numbers((id) => id % 3 === 1));
    expect(await everyPage("?scope=all&status=ready")).toEqual(numbers((id) => id % 3 === 2));
    expect(await everyPage("?scope=all&status=declined")).toEqual(numbers((id) => id % 3 === 0));
    const everything = await everyPage("?scope=all");
    expect(new Set(everything).size).toBe(everything.length);
    expect(everything).toEqual(expect.arrayContaining(["os-121", "os-900", "os-1", "os-120"]));
    expect(everything).toHaveLength(122);
  });

  it("filters by status together with person and title", async () => {
    all = mixed();
    // Person 3 asked for the odd ones; their titles are "Film <id>".
    expect(await everyPage("?scope=all&status=ready&person=3&title=film%201")).toEqual(numbers((id) => id % 3 === 2 && id % 2 === 1 && String(id).startsWith("1")));
  });

  it("refuses a status it doesn't know, and everyone's without `approvals` read", async () => {
    expect((await call("?scope=all&status=removed")).status).toBe(400);
    expect((await call("?scope=all&status=")).status).toBe(400);
    session.mockResolvedValue(member);
    expect((await call("?scope=all&status=ready")).status).toBe(403);
    expect(json).not.toHaveBeenCalled();
  });

  it("says how far each is, marks one's own, and reads no queue for one's own list", async () => {
    all = [raw(1, 8, { media: 3, days: 1 }), raw(2, 3, { media: 3 }), raw(3, 3)];
    downloads.mockResolvedValue(queue([downloading(1)]));
    const { body } = await call("?scope=all");
    expect(body.items[0]).toMatchObject({ mine: true, state: "approved", standing: { state: "downloading", pct: 62 } });
    expect(body.items[1]).toMatchObject({ standing: { state: "looking" } });
    expect(body.items[1]).not.toHaveProperty("mine");
    expect(body.items[2]).toMatchObject({ state: "here", standing: { state: "ready" } });
    expect(body).not.toHaveProperty("uncertain");
    account.mockResolvedValue({ failed: true });
    expect((await call("?scope=all")).body.items[0]).not.toHaveProperty("mine");
    downloads.mockClear();
    account.mockResolvedValue({ id: 8, failed: false });
    session.mockResolvedValue(member);
    await call();
    expect(downloads).not.toHaveBeenCalled();
  });

  it.each([
    ["the queue", () => downloads.mockResolvedValue(queue([], false))],
    ["the films", () => void (facts.movies = false)],
    ["both queues", () => downloads.mockRejectedValue(new Error("down"))],
  ])("calls nothing ready or missing by guess when %s can't be read", async (_, fail) => {
    fail();
    all = [raw(1, 3, { media: 3 })];
    const { body } = await call("?scope=all");
    expect(body.uncertain).toBe(true);
    expect(body.items[0].standing).toEqual({ state: "approved" });
    // Said also when the status asked for holds nothing.
    expect((await call("?scope=all&status=ready")).body).toMatchObject({ items: [], uncertain: true });
  });

  it("says nothing of a service that isn't set up, or of a request that failed", async () => {
    facts.movies = false;
    downloads.mockResolvedValue({ items: [], sources: [], importedToday: 0 });
    all = [raw(1, 3, { media: 3 })];
    expect((await call("?scope=all")).body).not.toHaveProperty("uncertain");
    downloads.mockResolvedValue(queue([], false));
    all = [raw(1, 3, { status: 4, media: 2 })];
    expect((await call("?scope=all")).body).not.toHaveProperty("uncertain");
  });

  it("is certain of what Overseerr itself calls available", async () => {
    facts.movies = false;
    all = [raw(1, 3)];
    expect((await call("?scope=all")).body).not.toHaveProperty("uncertain");
  });
});
