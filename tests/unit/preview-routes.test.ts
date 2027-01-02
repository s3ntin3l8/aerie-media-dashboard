// "Preview as a member" in the routes: which of them look at ?as=friend, and that it only ever takes away.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: {} })) }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
const levels = vi.hoisted(() => ({ getSectionLevels: vi.fn() }));
vi.mock("@/lib/auth/sectionLevels", () => levels);
const lib = vi.hoisted(() => ({ getLibrary: vi.fn(), needsWrite: vi.fn(() => false), parseLibraryQuery: vi.fn(() => ({})) }));
vi.mock("@/lib/media/library", () => lib);
const waiting = vi.hoisted(() => ({ getWaiting: vi.fn() }));
vi.mock("@/lib/requests/waiting", () => waiting);
const episodes = vi.hoisted(() => ({ getSeasonEpisodes: vi.fn() }));
vi.mock("@/lib/media/episodes", () => episodes);

import { GET as episodesGET } from "@/app/api/media/episodes/route";
import { GET as libraryGET } from "@/app/api/library/route";
import { GET as waitingGET } from "@/app/api/requests/waiting/route";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { getSessionUser } from "@/lib/session";

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && /\.tsx?$/.test(e.name))
    .map((e) => join(e.parentPath, e.name));
const source = (file: string) => readFileSync(file, "utf8");

/** The person, from getSessionUser() or straight from the session. */
const READS_PERSON = /getSessionUser\(\)|session\??\.user\??\.(role|groups)/;

/** Routes that read the person but not through viewerFor(), and why. */
const OTHERWISE: Record<string, string> = {
  "app/api/artwork/route.ts": "pictures only, and a friend's answers link them by alias, which is open to everyone",
  "app/api/snapshot/route.ts": "the browser filters it for the preview",
  "app/api/status/simple/route.ts": "statusFor() does it",
};

describe("who looks at ?as=friend", () => {
  it("is every route whose answer depends on the person", () => {
    const without = files("app/api").filter((f) => READS_PERSON.test(source(f)) && !source(f).includes("await viewerFor(")).sort();
    expect(without).toEqual(Object.keys(OTHERWISE).sort());
  });

  it("is nothing that changes something", () => {
    const users = [...files("app"), ...files("lib")].filter((f) => /previewViewer"/.test(source(f)));
    expect(users.length).toBeGreaterThan(30);
    for (const file of users) {
      expect(source(file), file).not.toMatch(/^["']use server["']/m);
      expect(source(file), file).not.toMatch(/export (async function|const) (POST|PUT|PATCH|DELETE)\b/);
    }
  });
});

const FRIEND: SectionLevels = { ...NO_LEVELS, library: "read" };
const as = (role: "admin" | "user", own: SectionLevels) => vi.mocked(getSessionUser).mockResolvedValue({ id: "u1", name: "Cleo", email: "", role, groups: [], levels: own });
const ask = (path: string) => new NextRequest(`http://aerie.example${path}`);

describe("an answer with ?as=friend", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    levels.getSectionLevels.mockResolvedValue(FRIEND);
    lib.getLibrary.mockResolvedValue({ items: [] });
    waiting.getWaiting.mockResolvedValue({ items: [] });
    episodes.getSeasonEpisodes.mockResolvedValue({ ok: true, episodes: [] });
  });

  it("is a friend's, not the admin's", async () => {
    as("admin", ADMIN_LEVELS);
    await libraryGET(ask("/api/library"));
    expect(lib.getLibrary).toHaveBeenLastCalledWith({}, expect.objectContaining({ role: "admin" }), true);
    await libraryGET(ask("/api/library?as=friend"));
    expect(lib.getLibrary).toHaveBeenLastCalledWith({}, expect.objectContaining({ id: "u1", role: "user", groups: ["friends"] }), false);
    await episodesGET(ask("/api/media/episodes?seriesId=7&season=1&as=friend"));
    expect(episodes.getSeasonEpisodes).toHaveBeenLastCalledWith(7, 1, false);
  });

  it("is refused where a friend is", async () => {
    as("admin", ADMIN_LEVELS);
    expect((await waitingGET(ask("/api/requests/waiting"))).status).toBe(200);
    waiting.getWaiting.mockClear();
    expect((await waitingGET(ask("/api/requests/waiting?as=friend"))).status).toBe(403);
    expect(waiting.getWaiting).not.toHaveBeenCalled();
  });

  it("gives a member with lower levels than a friend nothing more", async () => {
    as("user", NO_LEVELS);
    expect((await libraryGET(ask("/api/library?as=friend"))).status).toBe(403);
    expect(lib.getLibrary).not.toHaveBeenCalled();
  });
});
