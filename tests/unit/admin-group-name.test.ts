// The built-in admin group follows AERIE_ADMIN_GROUP, against a real migrated database.
import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn(async () => ({ id: "u1", name: "Ada", role: "admin" })) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

/** A fresh process with its own empty database, as after a restart with this setting. */
async function start(adminGroup: string) {
  vi.resetModules();
  vi.stubEnv("AERIE_ADMIN_GROUP", adminGroup);
  vi.stubEnv("DATABASE_URL", ":memory:");
  const { db, schema } = await import("@/lib/db/client");
  const { ensureDb } = await import("@/lib/db/bootstrap");
  const { seed } = await import("@/lib/db/seed");
  const actions = await import("@/app/(portal)/admin/permission-actions");
  await ensureDb();
  const groups = async () => (await db.select().from(schema.groups)).sort((a, b) => a.name.localeCompare(b.name));
  return { db, schema, seed, groups, ...actions };
}

afterEach(() => vi.unstubAllEnvs());

const members = [
  { name: "friends", label: "Friends" },
  { name: "guests", label: "Guests" },
];

describe("the built-in admin group", () => {
  it.each([
    ["the default name", "", "admins"],
    ["another name", "Admins", "Admins"],
  ])("is listed once with %s on a new installation", async (_, setting, name) => {
    const { groups, getPermissions, removeGroup } = await start(setting);
    expect(await groups()).toEqual([{ name, label: "Admins" }, ...members].sort((a, b) => a.name.localeCompare(b.name)));
    const data = await getPermissions();
    expect(data.adminGroup).toEqual({ name, label: "Admins" });
    expect(data.groups.map((g) => g.name)).toEqual(["friends", "guests"]);
    expect(await removeGroup(name)).toEqual({ ok: false, error: "The admin group can't be removed." });
  });

  it("leaves an old `admins` as an ordinary group that stays away once removed", async () => {
    const { db, schema, seed, groups, getPermissions, removeGroup } = await start("bosses");
    await db.insert(schema.groups).values({ name: "admins", label: "Admins" });

    await seed(db);
    expect((await getPermissions()).groups.find((g) => g.name === "admins")).toMatchObject({ builtin: false });

    expect(await removeGroup("admins")).toEqual({ ok: true });
    await seed(db);
    expect((await groups()).map((g) => g.name)).toEqual(["bosses", "friends", "guests"]);
  });

  it.each(["friends", "guests"])("keeps %s built in when the admin group has another name", async (name) => {
    const { getPermissions, removeGroup } = await start("bosses");
    expect((await getPermissions()).groups.find((g) => g.name === name)).toMatchObject({ builtin: true });
    expect(await removeGroup(name)).toEqual({ ok: false, error: "Built-in groups can't be removed." });
  });
});
