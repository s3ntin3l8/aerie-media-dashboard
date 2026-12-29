import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { FALLBACK_GROUP_SETTING } from "@/lib/db/defaults";
import { storedViewers } from "@/lib/auth/storedViewer";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import { mirrorUser } from "@/lib/integrations/registry";

const byId = async (id: string) => (await storedViewers()).find((u) => u.id === id);

beforeAll(async () => { await ensureDb(); });
beforeEach(async () => {
  await db.delete(schema.users);
  await db.delete(schema.sectionPermissions);
  await db.delete(schema.deploymentSettings);
  await db.insert(schema.groups).values([{ name: "helpers" }, { name: "friends" }]).onConflictDoNothing();
  await db.insert(schema.sectionPermissions).values([
    { groupName: "helpers", section: "approvals", level: "write" },
    { groupName: "friends", section: "library", level: "read" },
  ]);
  await db.insert(schema.deploymentSettings).values({ key: FALLBACK_GROUP_SETTING, value: "friends" });
});

describe("storedViewers", () => {
  it("works out the levels from the groups of the last visit", async () => {
    await mirrorUser({ id: "u1", name: "Ada", email: "ada@x", role: "user", groups: ["helpers"] });
    expect(await byId("u1")).toEqual({ id: "u1", name: "Ada", email: "ada@x", role: "user", groups: ["helpers"], levels: { ...NO_LEVELS, approvals: "write" } });
    await mirrorUser({ id: "u1", name: "Ada", email: "ada@x", role: "user", groups: [] });
    expect((await byId("u1"))?.levels).toEqual({ ...NO_LEVELS, library: "read" });
  });

  it("a permission changed since counts at once", async () => {
    await mirrorUser({ id: "u1", name: "Ada", email: "ada@x", role: "user", groups: ["helpers"] });
    await db.delete(schema.sectionPermissions);
    expect((await byId("u1"))?.levels).toEqual(NO_LEVELS);
  });

  it("gives an admin everything, and someone with unknown groups nothing, not the fallback", async () => {
    await db.insert(schema.users).values([
      { id: "a", name: "Boss", email: "b@x", role: "admin", createdAt: new Date() },
      { id: "old", name: "Old", email: "o@x", createdAt: new Date() },
    ]);
    expect((await byId("a"))?.levels).toEqual(ADMIN_LEVELS);
    expect((await byId("old"))?.levels).toEqual(NO_LEVELS);
  });

  it("devices and follows go with the person", async () => {
    await mirrorUser({ id: "u1", name: "Ada", email: "ada@x", role: "user", groups: [] });
    await db.insert(schema.pushDevices).values({ id: "d1", userId: "u1", endpoint: "https://push.example/1", keys: { p256dh: "p", auth: "a" }, name: "Phone", kinds: ["requests"], createdAt: new Date() });
    await db.insert(schema.seriesFollows).values({ userId: "u1", tvdbId: 1, createdAt: new Date() });
    await db.delete(schema.users);
    expect(await db.select().from(schema.pushDevices)).toEqual([]);
    expect(await db.select().from(schema.seriesFollows)).toEqual([]);
  });
});
