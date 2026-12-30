import { describe, it, expect, afterEach, vi } from "vitest";
import { defaultGroups } from "@/lib/db/defaults";

afterEach(() => vi.unstubAllEnvs());

describe("defaultGroups", () => {
  it.each([
    ["unset", "", "admins"],
    ["blank", "  ", "admins"],
    ["another name", " Admins ", "Admins"],
  ])("names the admin group when AERIE_ADMIN_GROUP is %s", (_, value, name) => {
    vi.stubEnv("AERIE_ADMIN_GROUP", value);
    expect(defaultGroups()).toEqual([
      [name, "Admins"],
      ["friends", "Friends"],
      ["guests", "Guests"],
    ]);
  });
});
