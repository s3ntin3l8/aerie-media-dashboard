// The first seed of section levels, against a real migrated database.
import { describe, it, expect, afterEach, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { createClient } from "@libsql/client";
import * as schema from "@/lib/db/schema";
import { seed } from "@/lib/db/seed";
import { DEFAULT_SECTION_LEVELS, FALLBACK_GROUP_SETTING } from "@/lib/db/defaults";

const { friends, guests } = DEFAULT_SECTION_LEVELS;

async function freshDb() {
  const db = drizzle(createClient({ url: ":memory:" }), { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return db;
}
type DB = Awaited<ReturnType<typeof freshDb>>;

const addUser = (db: DB, role: "admin" | "user") =>
  db.insert(schema.users).values({ id: role, name: role, email: `${role}@x`, role, createdAt: new Date() });

async function levelsOf(db: DB, group: string) {
  const rows = await db.select().from(schema.sectionPermissions).where(eq(schema.sectionPermissions.groupName, group));
  return Object.fromEntries(rows.map((r) => [r.section, r.level]));
}
const fallback = async (db: DB) =>
  (await db.select().from(schema.deploymentSettings).where(eq(schema.deploymentSettings.key, FALLBACK_GROUP_SETTING)))[0]?.value;

afterEach(() => vi.unstubAllEnvs());

describe("seeding section levels", () => {
  it.each([["empty", null], ["admin-only", "admin" as const]])("leaves the fallback unset on an %s installation", async (_name, role) => {
    const db = await freshDb();
    if (role) await addUser(db, role);
    await seed(db);
    expect(await levelsOf(db, "friends")).toEqual(friends);
    expect(await levelsOf(db, "guests")).toEqual(guests);
    expect(await fallback(db)).toBeUndefined();
  });

  it("keeps the members of an existing installation able to request", async () => {
    vi.stubEnv("AERIE_ADMIN_GROUP", "bosses");
    const db = await freshDb();
    // `admins` is left from the time it was still created whatever the admin group was called.
    await db.insert(schema.groups).values([{ name: "family" }, { name: "bosses" }, { name: "admins" }]);
    await addUser(db, "user");
    await seed(db);
    expect(await fallback(db)).toBe("friends");
    expect(await levelsOf(db, "friends")).toEqual(friends);
    expect(await levelsOf(db, "guests")).toEqual(friends);
    expect(await levelsOf(db, "family")).toEqual(friends);
    expect(await levelsOf(db, "admins")).toEqual(friends);
    expect(await levelsOf(db, "bosses")).toEqual({});
  });

  it("never overwrites an existing fallback setting", async () => {
    const db = await freshDb();
    await db.insert(schema.deploymentSettings).values({ key: FALLBACK_GROUP_SETTING, value: "guests" });
    await addUser(db, "user");
    await seed(db);
    expect(await fallback(db)).toBe("guests");
  });

  it("never overwrites stored levels, and does not upgrade a second time", async () => {
    const db = await freshDb();
    await seed(db);
    const guestsRequests = and(eq(schema.sectionPermissions.groupName, "guests"), eq(schema.sectionPermissions.section, "requests"));
    await db.update(schema.sectionPermissions).set({ level: "read" }).where(guestsRequests);
    await addUser(db, "user");
    await seed(db);
    expect(await levelsOf(db, "guests")).toEqual({ ...guests, requests: "read" });
    expect(await fallback(db)).toBeUndefined();
  });

  it("seeds nothing at all when the fallback can't be written with it", async () => {
    const db = await freshDb();
    await addUser(db, "user");
    await db.run("CREATE TRIGGER no_settings BEFORE INSERT ON deployment_settings BEGIN SELECT RAISE(ABORT, 'crash'); END");
    await expect(seed(db)).rejects.toThrow();
    expect(await db.select().from(schema.sectionPermissions)).toEqual([]);
  });
});
