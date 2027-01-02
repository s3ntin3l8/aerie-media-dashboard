// The real reviewRequest(), Overseerr client, operation log and database, with only fetch, the
// session and the stored Overseerr credentials stubbed: approving, declining and who may.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mockEnv } from "./clientsMocks";

vi.mock("@/lib/env", () => ({ env: { ...mockEnv().env, databaseUrl: "file::memory:" }, authConfigured: false }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceSecret: vi.fn(async (id: string) => (id === "overseerr" ? "key" : null)),
  getServiceConfigs: vi.fn(async () => []),
  getServiceCredentials: vi.fn(async (id: string) => (id === "overseerr" ? { baseUrl: "http://overseerr:5055", apiKey: "key", insecureTls: false } : null)),
  getDeploymentSetting: vi.fn(),
}));

import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { reviewRequest } from "@/app/(portal)/requests/actions";
import { GET as waiting } from "@/app/api/requests/waiting/route";
import { EXTRA_WAIT_MS } from "@/lib/requests/waiting";
import { GET as mine } from "@/app/api/requests/mine/route";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { clearEnrichCache } from "@/lib/integrations/clients";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";

const ask = () => new Request("http://aerie.example/api");

const session = vi.mocked(getSessionUser);
const as = (levels: Partial<SectionLevels>, over: object = {}) =>
  session.mockResolvedValue({ id: "boss@x", name: "Boss", email: "boss@x", role: "user", levels: { ...NO_LEVELS, ...levels }, ...over } as never);
const friend = () => as({ requests: "write" }, { id: "friend@x", name: "Friend", email: "friend@x" });

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
/** Overseerr's status by request id: 1 pending, 2 approved, 3 declined. */
let statuses: Map<number, number>;
let posted: string[];
let refuse = false;
let pendingDown = false;
/** Whether the request list says how many there are, and its requests when they were made. */
let bareList = false;
/** Holds the `filter=pending` or title reads back until it settles. */
let pendingHeld: Promise<void> | undefined;
let titlesHeld: Promise<void> | undefined;
/** Title reads under way, the most there were at once, and how many were started. */
let titlesNow = 0;
let titlesMost = 0;
let titlesStarted = 0;
/** The `filter=pending` reads made, as their `skip`. */
let pendingReads: number[];

const request = (id: number) => ({
  id,
  type: "movie",
  status: statuses.get(id),
  createdAt: bareList ? undefined : "2026-01-01T10:00:00Z",
  media: { tmdbId: 500 + id, status: 2 },
  requestedBy: { id: 7, displayName: "Friend", email: "friend@x" },
});

async function upstream(input: string, init?: RequestInit): Promise<Response> {
  const { pathname } = new URL(input);
  if (pathname === "/api/v1/user") return json({ pageInfo: { results: 1 }, results: [{ id: 7, email: "friend@x" }] });
  if (pathname === "/api/v1/user/7/quota") return json({ movie: { limit: 5, used: 2, days: 7 }, tv: {} });
  if (pathname === "/api/v1/request") {
    const q = new URL(input).searchParams;
    const [take, skip] = [Number(q.get("take")), Number(q.get("skip") ?? 0)];
    const pending = q.get("filter") === "pending";
    if (pending) pendingReads.push(skip);
    if (pending) await pendingHeld;
    if (pending && pendingDown) return json({ message: "down" }, 500);
    // Newest first: a higher id is a newer request.
    const ids = [...statuses.keys()].filter((id) => !pending || statuses.get(id) === 1).sort((a, b) => b - a);
    return json({ pageInfo: bareList ? undefined : { results: ids.length }, results: ids.slice(skip, skip + take).map(request) });
  }
  const review = /^\/api\/v1\/request\/(\d+)\/(approve|decline)$/.exec(pathname);
  if (review && init?.method === "POST") {
    if (refuse) return json({ message: "nope at overseerr.lan" }, 500);
    posted.push(pathname);
    statuses.set(Number(review[1]), review[2] === "approve" ? 2 : 3);
    return json(request(Number(review[1])));
  }
  const one = /^\/api\/v1\/request\/(\d+)$/.exec(pathname);
  if (one) return statuses.has(Number(one[1])) ? json(request(Number(one[1]))) : json({}, 404);
  const title = /^\/api\/v1\/movie\/(\d+)$/.exec(pathname);
  if (title) {
    titlesStarted++;
    titlesMost = Math.max(titlesMost, ++titlesNow);
    await titlesHeld;
    titlesNow--;
    return json({ title: `Film ${title[1]}`, releaseDate: "2025-01-01" });
  }
  return json({}, 404);
}

beforeEach(async () => {
  statuses = new Map([[1, 1], [2, 1]]);
  posted = [];
  refuse = false;
  pendingDown = false;
  bareList = false;
  pendingHeld = titlesHeld = undefined;
  titlesNow = titlesMost = 0;
  pendingReads = [];
  clearTtlCache();
  clearEnrichCache();
  vi.stubGlobal("fetch", vi.fn(upstream));
  vi.mocked(auth).mockResolvedValue({ user: {} } as never);
  await ensureDb();
  await db.delete(schema.requestDecisions);
  await db.delete(schema.actionLog);
});
/**
 * Lists are answered before all their titles are read. Reads left over would count in the next test,
 * and clearEnrichCache() with some still running lets the next background fill run more at once.
 */
async function titleReadsDone(): Promise<void> {
  let before: number;
  do {
    before = titlesStarted;
    await new Promise((resolve) => setTimeout(resolve, 10));
  } while (titlesNow > 0 || titlesStarted !== before);
}
afterEach(async () => {
  await titleReadsDone();
  vi.unstubAllGlobals();
});

const decisions = () => db.select().from(schema.requestDecisions);

describe("approving and declining", () => {
  it("approves, records who did it and keeps the decision", async () => {
    as({ approvals: "write" });
    expect(await reviewRequest("os-1", "approve")).toEqual({ ok: true, message: "Request approved" });
    expect(posted).toEqual(["/api/v1/request/1/approve"]);
    expect(await decisions()).toMatchObject([{ requestId: 1, decision: "approved", reason: null, byUserId: "boss@x" }]);
    expect(await db.select().from(schema.actionLog)).toMatchObject([{ action: "approve request", target: "request 1", ok: true }]);
  });

  it.each([["approve", undefined], ["decline", "Too big."]] as const)("logs the title the list has read (%s)", async (action, reason) => {
    as({ approvals: "write" });
    await (await waiting(ask())).json();
    expect((await reviewRequest("os-1", action, reason)).ok).toBe(true);
    expect(await db.select().from(schema.actionLog)).toMatchObject([{ action: `${action} request`, target: "Film 501", ok: true }]);
  });

  it("shows the friend the reason, never who decided", async () => {
    as({ approvals: "write" });
    expect(await reviewRequest("os-1", "decline", "  Too big for now.  ")).toEqual({ ok: true, message: "Request declined" });
    friend();
    const text = await (await mine(ask())).text();
    const body = JSON.parse(text);
    expect(body.items.find((r: { id: string }) => r.id === "os-1")).toMatchObject({ state: "declined", reason: "Too big for now." });
    expect(text).not.toContain("boss@x");
    expect(text).not.toContain("Boss");
  });

  it.each([
    ["no reason", "   ", "Please say why, so they know."],
    ["a reason over 300 characters", "x".repeat(301), "Please keep the reason under 300 characters."],
  ])("refuses to decline with %s", async (_name, reason, message) => {
    as({ approvals: "write" });
    expect(await reviewRequest("os-1", "decline", reason)).toEqual({ ok: false, message });
    expect(posted).toEqual([]);
  });

  it("changes nothing on a request someone else has decided", async () => {
    as({ approvals: "write" });
    statuses.set(1, 2);
    expect(await reviewRequest("os-1", "decline", "No")).toEqual({ ok: false, decided: true, message: "Someone else has already decided this request." });
    expect(await reviewRequest("os-99", "approve")).toEqual({ ok: false, decided: true, message: "This request no longer exists." });
    expect(posted).toEqual([]);
    expect(await decisions()).toEqual([]);
  });

  it("lets only one of two decisions at once through", async () => {
    as({ approvals: "write" });
    const [first, second] = await Promise.all([reviewRequest("os-1", "approve"), reviewRequest("os-1", "decline", "No")]);
    expect(first.ok).toBe(true);
    expect(second).toMatchObject({ ok: false, decided: true });
    expect(posted).toHaveLength(1);
  });

  it("keeps no decision when Overseerr refuses, and logs the failure", async () => {
    as({ approvals: "write" });
    refuse = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await reviewRequest("os-1", "decline", "No")).toEqual({ ok: false, message: "The request could not be updated. Please try again." });
    expect(await decisions()).toEqual([]);
    expect(await db.select().from(schema.actionLog)).toMatchObject([{ ok: false }]);
    warn.mockRestore();
  });

  it("says when the decision stands but the reason wasn't saved", async () => {
    as({ approvals: "write" });
    const insert = db.insert.bind(db);
    const spy = vi.spyOn(db, "insert").mockImplementation(((table: unknown) => {
      if (table === schema.requestDecisions) throw new Error("disk full");
      return insert(table as never);
    }) as never);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await reviewRequest("os-1", "decline", "No")).toEqual({ ok: true, message: "Request declined, but the reason wasn’t saved." });
    expect(posted).toHaveLength(1);
    spy.mockRestore();
    warn.mockRestore();
  });
});

describe("each `approvals` level", () => {
  it.each([["none"], ["read"]] as const)("%s can't decide", async (level) => {
    as({ approvals: level, requests: "write" });
    expect(await reviewRequest("os-1", "approve")).toEqual({ ok: false, message: "You don't have permission to approve or decline requests." });
    expect(posted).toEqual([]);
  });

  it("none sees no waiting list", async () => {
    as({ requests: "write" });
    expect((await waiting(ask())).status).toBe(403);
  });

  it("needs a session", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await waiting(ask())).status).toBe(401);
  });

  it.each([["read"], ["write"]] as const)("%s sees who waits, with the limit they have used", async (level) => {
    as({ approvals: level });
    statuses.set(2, 2);
    const res = await waiting(ask());
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toEqual({
      ok: true,
      items: [{ id: "os-1", title: "Film 501", kind: "movie", tmdbId: 501, year: 2025, requesterName: "Friend", askerKey: expect.stringMatching(/^(u\d+|gone)$/), askedAt: "2026-01-01T10:00:00Z", quota: { used: 2, limit: 5, days: 7 } }],
    });
  });

  it("is an admin's too", async () => {
    session.mockResolvedValue({ id: "a", role: "admin", email: "a@x", levels: ADMIN_LEVELS } as never);
    expect((await (await waiting(ask())).json()).items).toHaveLength(2);
  });
});

describe("requests older than the newest 250", () => {
  /** Request 1 waits; `newer` approved ones were made after it, and one more waits. */
  const behind = (newer: number) => {
    statuses = new Map([[1, 1]]);
    for (let id = 2; id <= newer + 1; id++) statuses.set(id, id === newer + 1 ? 1 : 2);
  };
  const ids = async () => (await (await waiting(ask())).json()).items.map((r: { id: string }) => r.id);

  beforeEach(() => as({ approvals: "write" }));

  it("keeps one that waits in the inbox, where it can be approved", async () => {
    behind(250);
    const items = (await (await waiting(ask())).json()).items;
    // The one in both reads is listed once.
    expect(items.map((r: { id: string }) => r.id)).toEqual(["os-251", "os-1"]);
    expect(items[1]).toMatchObject({ title: "Film 501", year: 2025, tmdbId: 501, requesterName: "Friend", askedAt: "2026-01-01T10:00:00Z", quota: { used: 2, limit: 5, days: 7 } });

    expect((await reviewRequest("os-1", "approve")).ok).toBe(true);
    expect(await ids()).toEqual(["os-251"]);
  });

  it("reads the waiting ones page by page", async () => {
    statuses = new Map(Array.from({ length: 260 }, (_, i) => [i + 1, 1]));
    expect(await ids()).toHaveLength(260);
    expect(pendingReads).toEqual([0, 100, 200]);
  });

  it("reads on without a count or a date from Overseerr", async () => {
    behind(250);
    bareList = true;
    expect(await ids()).toEqual(["os-251", "os-1"]);
    expect(pendingReads).toEqual([0]);
  });

  it("reads nothing more with fewer than 250 requests", async () => {
    behind(248);
    expect(await ids()).toEqual(["os-249", "os-1"]);
    expect(pendingReads).toEqual([]);
  });

  /** Answers the inbox while `hold` keeps a read back, then lets it go. */
  const whileHeld = async (hold: (held: Promise<void>) => void) => {
    let release!: () => void;
    hold(new Promise<void>((resolve) => (release = resolve)));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const answer = waiting(ask());
      let done = false;
      void answer.then(() => (done = true));
      while (!done) await vi.advanceTimersByTimeAsync(EXTRA_WAIT_MS);
      return (await (await answer).json()).items as { id: string; title: string }[];
    } finally {
      vi.useRealTimers();
      release();
    }
  };

  it("does not wait for a slow extra read, and lists the old one once it is read", async () => {
    behind(250);
    expect((await whileHeld((held) => (pendingHeld = held))).map((r) => r.id)).toEqual(["os-251"]);
    await vi.waitFor(async () => expect(await ids()).toEqual(["os-251", "os-1"]));
  });

  it("does not wait for slow titles, and names the requests once they are read", async () => {
    behind(250);
    expect((await whileHeld((held) => (titlesHeld = held)))[1]).toMatchObject({ id: "os-1", title: "Request 1" });
    await vi.waitFor(async () => expect((await (await waiting(ask())).json()).items[1].title).toBe("Film 501"));
  });

  it("asks for only a few titles at once", async () => {
    statuses = new Map(Array.from({ length: 260 }, (_, i) => [i + 1, 1]));
    await whileHeld((held) => (titlesHeld = held));
    // The list of the newest 250 fills its own titles with as many at once.
    expect(titlesMost).toBeLessThanOrEqual(12);
  });

  it("shows what it has when the extra read fails", async () => {
    behind(250);
    pendingDown = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const body = await (await waiting(ask())).json();
    expect(body).toMatchObject({ ok: true, items: [{ id: "os-251" }] });
    expect(body.items).toHaveLength(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("HTTP 500"));
    warn.mockRestore();
  });
});
