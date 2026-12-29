import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/auth";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { mirrorUser } from "@/lib/integrations/registry";
import { getSessionUser } from "@/lib/session";

// The real registry against the in-memory DB: a poll must read, not write.
const ada = { id: "m1", name: "Ada", email: "ada@x", role: "user" as const, groups: ["friends", "helpers"] };

const stored = async () => (await db.select().from(schema.users).where(eq(schema.users.id, ada.id)))[0];
const links = () => db.select().from(schema.accountLinks).where(eq(schema.accountLinks.portalUserId, ada.id));
const writes = () => vi.spyOn(db, "insert");

beforeAll(async () => { await ensureDb(); });
beforeEach(async () => {
  await db.delete(schema.users);
  await mirrorUser(ada);
});
afterEach(() => vi.restoreAllMocks());

describe("mirrorUser", () => {
  it("does not write again for repeated polls by the same person", async () => {
    vi.mocked(auth).mockResolvedValue({ user: ada } as never);
    const insert = writes();
    const update = vi.spyOn(db, "update");
    await getSessionUser();
    await getSessionUser();
    await getSessionUser();
    expect(insert).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("writes a changed name, role and groups from the session", async () => {
    const change = { name: "Ada L.", role: "admin" as const, groups: ["helpers"] };
    vi.mocked(auth).mockResolvedValue({ user: { ...ada, ...change } } as never);
    await getSessionUser();
    expect(await stored()).toMatchObject(change);
  });

  it.each([
    ["name", { name: "Ada L." }],
    ["e-mail", { email: "ada@y" }],
    ["role", { role: "admin" as const }],
    ["groups", { groups: ["friends"] }],
    ["emptied groups", { groups: [] }],
  ])("writes a changed %s on the next request", async (_what, change) => {
    await mirrorUser({ ...ada, ...change });
    expect(await stored()).toMatchObject(change);
  });

  it("does not count the same groups in another order as a change", async () => {
    const insert = writes();
    await mirrorUser({ ...ada, groups: ["helpers", "friends"] });
    expect(insert).not.toHaveBeenCalled();
  });

  it.each([[["friends"]], [[] as string[]]])("fills groups that are still null with %j", async (groups) => {
    await db.update(schema.users).set({ groups: null }).where(eq(schema.users.id, ada.id));
    await mirrorUser({ ...ada, groups });
    expect((await stored()).groups).toEqual(groups);
  });

  it("writes a removed member again", async () => {
    await db.delete(schema.users);
    await mirrorUser(ada);
    expect(await stored()).toMatchObject(ada);
    expect(await links()).toHaveLength(1);
  });

  it("writes a row changed elsewhere again", async () => {
    await db.update(schema.users).set({ role: "admin" }).where(eq(schema.users.id, ada.id));
    await mirrorUser(ada);
    expect((await stored()).role).toBe("user");
  });

  it("restores a missing account link", async () => {
    await db.delete(schema.accountLinks);
    await mirrorUser(ada);
    expect(await links()).toHaveLength(1);
  });

  it("does not count a failed write as written", async () => {
    writes().mockImplementationOnce(() => { throw new Error("database is locked"); });
    await mirrorUser({ ...ada, name: "Ada L." });
    expect((await stored()).name).toBe("Ada");
    await mirrorUser({ ...ada, name: "Ada L." });
    expect((await stored()).name).toBe("Ada L.");
  });
});
