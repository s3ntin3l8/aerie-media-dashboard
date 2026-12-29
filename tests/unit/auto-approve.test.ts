import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { encrypt } from "@/lib/crypto";
import { getSessionUser } from "@/lib/session";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import { invalidateRegistryCache } from "@/lib/integrations/registry";
import { clearCache } from "@/lib/integrations/clients";
import { approvalChoices, withApproval, alwaysApproved } from "@/lib/admin/autoApprove";
import { getApprovalChoices, setAutoApprove } from "@/app/(portal)/admin/actions";

// Request (32), vote (8), a 4K bit (32768) and a bit above 32 — none of them may ever change.
const OTHER = 32 + 8 + 32768 + 2 ** 33;
const ALL = 128;
const MOVIE = 256;
const TV = 512;

/** A stubbed Overseerr: users 1 (owner), 5 (Ada) and 6 (Bo), found by e-mail. */
let permissions: Map<number, number>;
let posts: { path: string; body: unknown }[];
let failWrite = false;
let dropWrite = false;
let failConfirm = false;
let failUsers = false;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

async function overseerr(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const path = new URL(String(input)).pathname;
  if (path === "/api/v1/user") {
    if (failUsers) return json({ message: "down" }, 500);
    return json({ pageInfo: { results: 3 }, results: [{ id: 1, email: "boss@x.test" }, { id: 5, email: "ada@x.test" }, { id: 6, email: "bo@x.test" }] });
  }
  const match = /^\/api\/v1\/user\/(\d+)(\/settings\/permissions)?$/.exec(path);
  if (!match) return json({ message: "no such path" }, 404);
  const id = Number(match[1]);
  if (init?.method === "POST") {
    const body = JSON.parse(String(init.body));
    posts.push({ path, body });
    if (failWrite) return json({ message: "You do not have permission to modify this user" }, 403);
    if (!dropWrite) permissions.set(id, body.permissions);
    return json({ permissions: permissions.get(id) });
  }
  if (failConfirm && posts.length) return json({ message: "down" }, 500);
  return json({ id, permissions: permissions.get(id) });
}

const asAdmin = () => vi.mocked(getSessionUser).mockResolvedValue({ id: "boss", name: "Boss", role: "admin", levels: ADMIN_LEVELS } as never);
const asUser = () => vi.mocked(getSessionUser).mockResolvedValue({ id: "ada", name: "Ada", role: "user", levels: NO_LEVELS } as never);
const log = () => db.select().from(schema.actionLog).orderBy(schema.actionLog.id);
const choose = (userId: string, kind: "movies" | "series", on: boolean) => setAutoApprove({ userId, kind, on });

beforeAll(async () => {
  await ensureDb();
  const enc = encrypt("key");
  await db.insert(schema.services).values({ id: "overseerr", name: "Overseerr", cat: "automation", icon: "dns", host: "o.test", baseUrl: "http://overseerr.test" }).onConflictDoNothing();
  await db.insert(schema.serviceSecrets).values({ serviceId: "overseerr", kind: "apiKey", ...enc, updatedAt: new Date() }).onConflictDoNothing();
  for (const id of ["boss", "ada", "bo", "stranger"]) {
    await db.insert(schema.users).values({ id, name: id, email: `${id}@x.test`, role: id === "boss" ? "admin" : "user", createdAt: new Date() }).onConflictDoNothing();
  }
});

beforeEach(async () => {
  vi.clearAllMocks();
  asAdmin();
  clearCache();
  invalidateRegistryCache();
  permissions = new Map([[1, 2], [5, OTHER], [6, OTHER + ALL]]);
  posts = [];
  failWrite = dropWrite = failConfirm = failUsers = false;
  await db.delete(schema.actionLog);
  vi.stubGlobal("fetch", vi.fn(overseerr));
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("setAutoApprove", () => {
  it.each([
    ["movies", true, OTHER, OTHER + MOVIE],
    ["series", true, OTHER, OTHER + TV],
    ["movies", false, OTHER + MOVIE + TV, OTHER + TV],
    ["series", false, OTHER + MOVIE + TV, OTHER + MOVIE],
    ["series", true, OTHER + MOVIE, OTHER + MOVIE + TV],
    // The combined bit counts as both: switching one off keeps the other with its own bit.
    ["movies", false, OTHER + ALL, OTHER + TV],
    ["series", false, OTHER + ALL, OTHER + MOVIE],
    ["movies", false, OTHER + ALL + MOVIE + TV, OTHER + TV],
  ] as const)("%s → %s turns %i into %i and nothing else", async (kind, on, before, after) => {
    permissions.set(5, before);
    const saved = await choose("ada", kind, on);
    expect(posts).toEqual([{ path: "/api/v1/user/5/settings/permissions", body: { permissions: after } }]);
    expect(saved).toEqual({ ok: true, state: { status: "choice", ...approvalChoices(after) } });
    expect(await log()).toMatchObject([{ serviceId: "overseerr", target: `ada (${kind})`, ok: true }]);
  });

  it("writes nothing when the choice already holds, the combined bit included", async () => {
    expect(await choose("bo", "movies", true)).toEqual({ ok: true, state: { status: "choice", movies: true, series: true } });
    expect(posts).toEqual([]);
  });

  it("keeps both of two changes made at the same time", async () => {
    await Promise.all([choose("ada", "movies", true), choose("ada", "series", true)]);
    expect(permissions.get(5)).toBe(OTHER + MOVIE + TV);
  });

  it.each([
    ["the owner", "boss", 0],
    ["an administrator", "ada", OTHER + 2],
    ["a request manager", "ada", OTHER + 16],
  ])("refuses to change %s", async (_who, userId, value) => {
    if (userId === "ada") permissions.set(5, value);
    const saved = await choose(userId, "movies", false);
    expect(saved).toMatchObject({ ok: false, error: expect.stringContaining("always approves") });
    expect(posts).toEqual([]);
    expect(await log()).toMatchObject([{ ok: false }]);
  });

  it("gives the reason when Overseerr refuses the write, and logs it", async () => {
    failWrite = true;
    const saved = await choose("ada", "movies", true);
    expect(saved).toMatchObject({ ok: false, error: expect.stringMatching(/didn't accept the change.*403/) });
    expect(permissions.get(5)).toBe(OTHER);
    expect(await log()).toMatchObject([{ ok: false }]);
  });

  it("reports a write that didn't stick, or couldn't be confirmed", async () => {
    dropWrite = true;
    expect(await choose("ada", "movies", true)).toMatchObject({ ok: false, error: expect.stringContaining("didn't keep") });
    dropWrite = false;
    posts = [];
    failConfirm = true;
    expect(await choose("ada", "movies", true)).toMatchObject({ ok: false, error: expect.stringContaining("couldn't be confirmed") });
  });

  it("doesn't blame Overseerr for a failure of its own", async () => {
    vi.spyOn(db, "select").mockImplementationOnce(() => { throw new Error("disk full"); });
    expect(await choose("ada", "movies", true)).toEqual({ ok: false, error: "The change couldn't be saved. Try again." });
    expect(posts).toEqual([]);
  });

  it("never writes when the current number can't be read", async () => {
    permissions.delete(5);
    expect(await choose("ada", "movies", true)).toMatchObject({ ok: false });
    expect(posts).toEqual([]);
  });

  it("refuses an unknown person, one without an account, an unreadable account and a made-up kind", async () => {
    expect(await choose("ghost", "movies", true)).toMatchObject({ ok: false, error: expect.stringContaining("no longer exists") });
    expect(await choose("stranger", "movies", true)).toMatchObject({ ok: false, error: expect.stringContaining("no Overseerr account") });
    failUsers = true;
    clearCache();
    expect(await choose("ada", "movies", true)).toMatchObject({ ok: false, error: expect.stringContaining("couldn't be read") });
    expect(await choose("ada", "music" as never, true)).toMatchObject({ ok: false });
    expect(posts).toEqual([]);
  });

  it("refuses a non-admin without reaching Overseerr or writing a log row", async () => {
    asUser();
    await expect(choose("ada", "movies", true)).rejects.toThrow("forbidden");
    await expect(getApprovalChoices()).rejects.toThrow("forbidden");
    expect(fetch).not.toHaveBeenCalled();
    expect(await log()).toEqual([]);
  });

  it("uses an account link before the e-mail match", async () => {
    await db.insert(schema.accountLinks).values({ portalUserId: "stranger", overseerrUserId: "5", linked: true });
    await choose("stranger", "series", true);
    expect(permissions.get(5)).toBe(OTHER + TV);
    await db.delete(schema.accountLinks);
  });
});

describe("getApprovalChoices", () => {
  it("says for each member what applies", async () => {
    const read = await getApprovalChoices();
    expect(read).toMatchObject({
      ok: true,
      people: {
        boss: { status: "always", reason: "owner" },
        ada: { status: "choice", movies: false, series: false },
        bo: { status: "choice", movies: true, series: true },
        stranger: { status: "unlinked" },
      },
    });
  });

  it("marks what it couldn't read instead of guessing", async () => {
    permissions.delete(5);
    expect(await getApprovalChoices()).toMatchObject({ ok: true, people: { ada: { status: "unreadable" } } });
    clearCache();
    failUsers = true;
    expect(await getApprovalChoices()).toMatchObject({ ok: true, people: { ada: { status: "unreadable" } } });
  });

  it("says so when Overseerr has no API key", async () => {
    const saved = await db.select().from(schema.serviceSecrets);
    await db.delete(schema.serviceSecrets);
    invalidateRegistryCache();
    expect(await getApprovalChoices()).toMatchObject({ ok: false, error: expect.stringContaining("isn't set up") });
    await db.insert(schema.serviceSecrets).values(saved);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("permission bits", () => {
  it("ignores bits above 32 when reading and keeps them when writing", () => {
    expect(withApproval(2 ** 40, "movies", true)).toBe(2 ** 40 + MOVIE);
    expect(alwaysApproved(9, 2 ** 40)).toBeNull();
  });
});
