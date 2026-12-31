import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { eq } from "drizzle-orm";

vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { getSessionUser } from "@/lib/session";
import { getSectionLevels } from "@/lib/auth/permissions";
import { NO_LEVELS } from "@/lib/auth/sections";
import { FALLBACK_GROUP_SETTING } from "@/lib/db/defaults";
import { addGroup, getPermissions, removeGroup, setFallbackGroup, setSectionLevel } from "@/app/(portal)/admin/permission-actions";

const as = (role: "admin" | "user") => vi.mocked(getSessionUser).mockResolvedValue({ id: "u1", name: "Ada", role } as never);
const levelsOf = (group: string) => getSectionLevels({ role: "user", groups: [group] });
const fallback = async () =>
  (await db.select().from(schema.deploymentSettings).where(eq(schema.deploymentSettings.key, FALLBACK_GROUP_SETTING)))[0]?.value ?? null;
const rows = async (name: string) => ({
  groups: await db.select().from(schema.groups).where(eq(schema.groups.name, name)),
  levels: await db.select().from(schema.sectionPermissions).where(eq(schema.sectionPermissions.groupName, name)),
  visibility: await db.select().from(schema.serviceVisibility).where(eq(schema.serviceVisibility.groupName, name)),
});

beforeAll(async () => {
  await ensureDb();
  await db.insert(schema.services).values({ id: "perm-svc", name: "Svc", cat: "infra", icon: "dns", host: "svc.test" }).onConflictDoNothing();
});
beforeEach(() => as("admin"));
afterEach(() => vi.restoreAllMocks());

describe("permission actions: admin only", () => {
  it("refuses a member on every action and changes nothing", async () => {
    as("user");
    await expect(getPermissions()).rejects.toThrow("forbidden");
    await expect(setSectionLevel("friends", "downloads", "write")).rejects.toThrow("forbidden");
    await expect(addGroup("intruders")).rejects.toThrow("forbidden");
    await expect(removeGroup("guests")).rejects.toThrow("forbidden");
    await expect(setFallbackGroup("friends")).rejects.toThrow("forbidden");
    expect((await rows("intruders")).groups).toEqual([]);
    expect((await levelsOf("friends")).downloads).toBe("none");
    expect(await fallback()).toBeNull();
  });
});

describe("setSectionLevel", () => {
  it("stores the level, which the next permission check sees", async () => {
    expect((await levelsOf("guests")).library).toBe("none");
    expect(await setSectionLevel("guests", "library", "write")).toEqual({ ok: true });
    expect((await levelsOf("guests")).library).toBe("write");
    expect(await setSectionLevel("guests", "library", "none")).toEqual({ ok: true });
    expect((await levelsOf("guests")).library).toBe("none");
  });

  it("accepts read but not write for streams", async () => {
    expect(await setSectionLevel("guests", "streams", "write")).toMatchObject({ ok: false });
    expect((await levelsOf("guests")).streams).toBe("none");
    expect(await setSectionLevel("guests", "streams", "read")).toEqual({ ok: true });
    expect((await levelsOf("guests")).streams).toBe("read");
  });

  it.each([
    ["an unknown section", "friends", "nope", "read", "Unknown section."],
    ["an unknown level", "friends", "library", "owner", "That level isn't available for this section."],
    ["an unknown group", "ghosts", "library", "read", "That group no longer exists."],
    ["the admin group", "admins", "library", "none", "Admins can always do everything."],
  ])("rejects %s", async (_, group, section, level, error) => {
    expect(await setSectionLevel(group, section as never, level as never)).toEqual({ ok: false, error });
    expect((await rows("ghosts")).levels).toEqual([]);
    expect((await rows("admins")).levels).toEqual([]);
  });

  it("reports a database failure without its technical message", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(db, "insert").mockImplementation(() => { throw new Error("SQLITE_BUSY"); });
    expect(await setSectionLevel("friends", "library", "write")).toEqual({ ok: false, error: "The change couldn't be saved. Try again." });
  });
});

describe("addGroup / removeGroup", () => {
  it("adds a trimmed, case-preserved group with no access", async () => {
    expect(await addGroup("  Media Helpers ")).toEqual({ ok: true });
    expect(await levelsOf("Media Helpers")).toEqual(NO_LEVELS);
    const data = await getPermissions();
    expect(data.groups.find((g) => g.name === "Media Helpers")).toMatchObject({ builtin: false, levels: NO_LEVELS });
  });

  it("does not revive leftover rows of an earlier group of that name", async () => {
    await db.run("PRAGMA foreign_keys = OFF");
    await db.insert(schema.sectionPermissions).values({ groupName: "revenant", section: "downloads", level: "write" });
    expect(await addGroup("revenant")).toEqual({ ok: true });
    expect(await levelsOf("revenant")).toEqual(NO_LEVELS);
  });

  it.each([
    ["an empty name", "   ", "Enter the group's name."],
    ["the admin group", "admins", "That is the admin group. It can always do everything."],
    ["a listed group", "friends", "That group is already listed."],
  ])("rejects %s", async (_, name, error) => {
    expect(await addGroup(name)).toEqual({ ok: false, error });
  });

  it("removes a group with its levels, visibility and fallback", async () => {
    await addGroup("temps");
    await setSectionLevel("temps", "library", "read");
    await db.insert(schema.serviceVisibility).values({ serviceId: "perm-svc", groupName: "temps", visible: true });
    await setFallbackGroup("temps");
    expect(await removeGroup("temps")).toEqual({ ok: true });
    expect(await rows("temps")).toEqual({ groups: [], levels: [], visibility: [] });
    expect(await fallback()).toBeNull();
  });

  it("keeps another group's fallback setting", async () => {
    await addGroup("temps2");
    await setFallbackGroup("friends");
    await removeGroup("temps2");
    expect(await fallback()).toBe("friends");
    await setFallbackGroup(null);
  });

  it.each([
    ["a built-in group", "guests", "Built-in groups can't be removed."],
    ["the admin group", "admins", "The admin group can't be removed."],
    ["an unknown group", "ghosts", "That group no longer exists."],
  ])("refuses to remove %s", async (_, name, error) => {
    expect(await removeGroup(name)).toEqual({ ok: false, error });
  });
});

describe("setFallbackGroup", () => {
  it("sets and unsets what unlisted people count as", async () => {
    expect(await setFallbackGroup("friends")).toEqual({ ok: true });
    expect((await levelsOf("stranger")).requests).toBe("write");
    expect((await getPermissions()).fallbackGroup).toBe("friends");
    expect(await setFallbackGroup(null)).toEqual({ ok: true });
    expect(await levelsOf("stranger")).toEqual(NO_LEVELS);
    expect((await getPermissions()).fallbackGroup).toBeNull();
  });

  it.each([
    ["the admin group", "admins"],
    ["an unknown group", "ghosts"],
  ])("rejects %s", async (_, name) => {
    expect(await setFallbackGroup(name)).toMatchObject({ ok: false });
    expect(await fallback()).toBeNull();
  });
});

describe("getPermissions", () => {
  it("lists friends first and guests last, without the admin group", async () => {
    await addGroup("zz-crew");
    const names = (await getPermissions()).groups.map((g) => g.name);
    expect(names[0]).toBe("friends");
    expect(names.at(-1)).toBe("guests");
    expect(names).toContain("zz-crew");
    expect(names).not.toContain("admins");
    await removeGroup("zz-crew");
  });
});
