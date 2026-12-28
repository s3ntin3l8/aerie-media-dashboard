import { describe, it, expect } from "vitest";
import { ADMIN_LEVELS, NO_LEVELS, SECTIONS, atLeast, isLevel, isSection } from "@/lib/auth/sections";
import { DEFAULT_SECTION_LEVELS } from "@/lib/db/defaults";

describe("atLeast", () => {
  it("orders none < read < write", () => {
    const { friends } = DEFAULT_SECTION_LEVELS;
    expect(atLeast(friends, "requests", "write")).toBe(true);
    expect(atLeast(friends, "library", "read")).toBe(true);
    expect(atLeast(friends, "library", "write")).toBe(false);
    expect(atLeast(friends, "approvals", "read")).toBe(false);
    expect(atLeast(friends, "approvals", "none")).toBe(true);
  });

  it("gives admins every section and nobody else a default beyond the table", () => {
    for (const s of SECTIONS) {
      expect(atLeast(ADMIN_LEVELS, s, "write")).toBe(true);
      expect(atLeast(NO_LEVELS, s, "read")).toBe(false);
    }
    expect(DEFAULT_SECTION_LEVELS.guests).toEqual(NO_LEVELS);
  });
});

describe("isSection / isLevel", () => {
  it("accept only the known names", () => {
    expect(isSection("system")).toBe(true);
    expect(isSection("admin")).toBe(false);
    expect(isSection("toString")).toBe(false);
    expect(isLevel("read")).toBe(true);
    expect(isLevel("Write")).toBe(false);
    expect(isLevel(undefined)).toBe(false);
  });
});
