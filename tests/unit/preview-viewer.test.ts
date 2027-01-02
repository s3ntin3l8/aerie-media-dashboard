import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const levels = vi.hoisted(() => ({ getSectionLevels: vi.fn() }));
vi.mock("@/lib/auth/sectionLevels", () => levels);

import { viewerFor } from "@/lib/auth/previewViewer";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { AppUser } from "@/lib/types";

const FRIEND: SectionLevels = { ...NO_LEVELS, library: "read" };
const person = (role: AppUser["role"], own: SectionLevels): AppUser => ({ id: "u1", name: "Cleo", email: "cleo@example.com", role, groups: ["family"], levels: own });
const ask = (query: string) => new Request(`https://aerie.example.com/api/library${query}`);

describe("viewerFor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    levels.getSectionLevels.mockResolvedValue(FRIEND);
  });

  it("gives an admin asking as a friend a friend's role, group and levels, and keeps who they are", async () => {
    const viewer = await viewerFor(ask("?q=a&as=friend"), person("admin", ADMIN_LEVELS));
    expect(viewer).toEqual({ id: "u1", name: "Cleo", email: "cleo@example.com", role: "user", groups: ["friends"], levels: FRIEND });
    expect(levels.getSectionLevels).toHaveBeenCalledWith({ role: "user", groups: ["friends"] });
  });

  it.each(["", "?as=", "?as=admin", "?as=FRIEND"])("leaves an admin as they are with %j", async (query) => {
    const admin = person("admin", ADMIN_LEVELS);
    expect(await viewerFor(ask(query), admin)).toBe(admin);
  });

  it("changes nothing for a member, whose levels may be lower than a friend's", async () => {
    const member = person("user", NO_LEVELS);
    expect(await viewerFor(ask("?as=friend"), member)).toBe(member);
    expect(levels.getSectionLevels).not.toHaveBeenCalled();
  });
});
