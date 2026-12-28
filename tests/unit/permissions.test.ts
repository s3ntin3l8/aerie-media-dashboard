import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));

import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { getSessionUser } from "@/lib/session";
import { getSectionLevels, requireSection } from "@/lib/auth/permissions";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import { DEFAULT_SECTION_LEVELS, FALLBACK_GROUP_SETTING } from "@/lib/db/defaults";

const { friends } = DEFAULT_SECTION_LEVELS;
const member = (...groups: string[]) => getSectionLevels({ role: "user", groups });
const setFallback = (value: string) => db.insert(schema.deploymentSettings).values({ key: FALLBACK_GROUP_SETTING, value });

beforeAll(async () => {
  await ensureDb();
  await db.insert(schema.groups).values({ name: "crew" }).onConflictDoNothing();
  await db.insert(schema.sectionPermissions).values([
    { groupName: "crew", section: "downloads", level: "write" },
    { groupName: "crew", section: "library", level: "none" },
    { groupName: "crew", section: "system", level: "write" },
  ]);
});
beforeEach(async () => { await db.delete(schema.deploymentSettings); });
afterEach(() => vi.restoreAllMocks());

describe("getSectionLevels", () => {
  it("takes the highest level per section across several groups", async () => {
    expect(await member("friends", "crew", "unknown")).toEqual({ ...friends, downloads: "write", system: "write" });
  });

  it("gives someone in no listed group nothing without a fallback", async () => {
    expect(await member("unknown")).toEqual(NO_LEVELS);
    expect(await member()).toEqual(NO_LEVELS);
  });

  it("gives someone in no listed group the fallback group's levels", async () => {
    await setFallback("friends");
    expect(await member("unknown")).toEqual(friends);
  });

  it("does not add the fallback to someone in a listed group", async () => {
    await setFallback("friends");
    expect(await member("guests")).toEqual(NO_LEVELS);
  });

  it("gives an admin write everywhere, whatever the groups", async () => {
    expect(await getSectionLevels({ role: "admin", groups: ["guests"] })).toEqual(ADMIN_LEVELS);
  });

  it("fails closed for a member, not an admin, when the levels can't be read", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(db, "select").mockImplementation(() => { throw new Error("disk gone"); });
    expect(await member("friends")).toEqual(NO_LEVELS);
    expect(await getSectionLevels({ role: "admin", groups: [] })).toEqual(ADMIN_LEVELS);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("disk gone"));
  });
});

describe("requireSection", () => {
  it("returns the session user at a high enough level, else throws forbidden", async () => {
    const user = { id: "m", levels: friends };
    vi.mocked(getSessionUser).mockResolvedValue(user as never);
    await expect(requireSection("library", "read")).resolves.toBe(user);
    await expect(requireSection("library", "write")).rejects.toThrow("forbidden");
  });
});
