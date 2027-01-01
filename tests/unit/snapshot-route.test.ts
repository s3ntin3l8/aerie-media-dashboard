import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("next/server", () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number; headers?: Record<string, string> }) => {
      const headers = new Headers(init?.headers);
      return new Response(JSON.stringify(body), { status: init?.status, headers });
    },
  },
}));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/data/snapshot", () => ({ getSnapshot: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn(async () => () => true) }));

import { auth } from "@/auth";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import { getSnapshot } from "@/lib/data/snapshot";
import { GET } from "@/app/api/snapshot/route";
import { getSessionUser } from "@/lib/session";
import { levelsFor } from "../levels";
import { emptySnapshot } from "../snapshotFixture";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getSessionUser).mockImplementation(async () => {
    const { user } = (await vi.mocked(auth)()) as unknown as typeof member;
    return { id: user.email, name: user.name, email: user.email, role: user.role as "admin" | "user", groups: [], levels: levelsFor(user.role) };
  });
});

// Sessions carry no `id` (auth.ts never sets one), so the portal id is the email.
const member = { user: { name: "Mia", email: "mia@x", role: "user" } };
const admin = { user: { name: "Admin", email: "admin@x", role: "admin" } };
const ask = (tag?: string) => GET(new Request("http://x/api/snapshot", { headers: tag ? { "If-None-Match": tag } : {} }));
const snap = {
  ...emptySnapshot(),
  activeStreams: 2,
  nowPlaying: [{ id: "s1", user: "Sam Other" }, { id: "s2", user: "Ada Other" }],
  requests: [
    { id: "mine", portalUser: "mia@x", requesterName: "Mia", requesterEmail: "mia@x" },
    { id: "theirs", portalUser: "sam@x", requesterName: "Sam Other", requesterEmail: "sam@x", user: "Sam Other" },
    { id: "nobody", requesterName: "Ghost", requesterEmail: "ghost@x", user: "Ghost" },
  ],
};

describe("GET /api/snapshot", () => {
  it("returns the full snapshot for admins", async () => {
    vi.mocked(auth).mockResolvedValue(admin as never);
    vi.mocked(getSnapshot).mockResolvedValue(snap as never);

    const res = await ask();
    expect(await res.json()).toEqual({ ...snap, viewer: { role: "admin", levels: levelsFor("admin"), dismissed: [] } });
  });

  it("sends a member only their own requests and nobody else's name or email", async () => {
    vi.mocked(auth).mockResolvedValue(member as never);
    vi.mocked(getSnapshot).mockResolvedValue(snap as never);

    const res = await ask();
    const body = await res.json();
    expect(body.requests).toEqual([{ id: "mine", portalUser: "mia@x", requesterName: "Mia" }]);
    expect(body.nowPlaying).toEqual([]);
    expect(body.activeStreams).toBe(0);
    expect(JSON.stringify([body.requests, body.nowPlaying])).not.toMatch(/Sam|Ada|Ghost|sam@|ghost@/);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("sends the person's own current role and levels, and nothing else about them", async () => {
    vi.mocked(auth).mockResolvedValue(member as never);
    vi.mocked(getSnapshot).mockResolvedValue(snap as never);
    const levels = { ...levelsFor("user"), requests: "read" as const };
    vi.mocked(getSessionUser).mockResolvedValue({ id: "mia@x", name: "Mia", email: "mia@x", role: "user", groups: ["guests"], levels });

    expect((await (await ask()).json()).viewer).toEqual({ role: "user", levels });
  });

  it("sends what someone with `system` write dismissed, without what is hidden from them by now", async () => {
    const mine = { key: "disk:/data", tone: "warn", title: "/data is 93% full", at: "2026-10-12T10:00:00.000Z" };
    const hidden = { ...mine, key: "service:radarr", title: "Radarr isn’t responding" };
    await ensureDb();
    await db.insert(schema.users).values({ id: "mia@x", name: "Mia", email: "mia@x", createdAt: new Date() });
    await db.insert(schema.preferences).values({ userId: "mia@x", dismissedProblems: JSON.stringify([mine, hidden]) });
    vi.mocked(auth).mockResolvedValue(member as never);
    vi.mocked(getSnapshot).mockResolvedValue({ ...emptySnapshot(), services: [{ id: "radarr", name: "Radarr", cat: "automation", host: "radarr.test", beats: [] }] } as never);
    vi.mocked(getServiceAccess).mockResolvedValueOnce(() => false);
    const user = { id: "mia@x", name: "Mia", email: "mia@x", role: "user" as const, groups: [] };
    vi.mocked(getSessionUser).mockResolvedValueOnce({ ...user, levels: { ...levelsFor("user"), system: "write" } });
    expect((await (await ask()).json()).viewer.dismissed).toEqual([mine]);

    vi.mocked(getSessionUser).mockResolvedValueOnce({ ...user, levels: { ...levelsFor("user"), system: "read" } });
    expect((await (await ask()).json()).viewer).not.toHaveProperty("dismissed");
  });

  it("sends two members each their own stream, without account ids or the other's portal id", async () => {
    const stream = (id: string, portalUser: string, sourceUserId: string) => ({ id, user: "Sam", src: "plex", portalUser, sourceUserId });
    vi.mocked(getSnapshot).mockResolvedValue({
      ...emptySnapshot(),
      activeStreams: 3,
      // Both are called Sam upstream; the third stream is nobody's.
      nowPlaying: [stream("s1", "mia@x", "71"), stream("s2", "sam@x", "72"), { id: "s3", user: "Mia", src: "plex", sourceUserId: "73" }],
    } as never);

    for (const [email, id, other] of [["mia@x", "s1", "sam@x"], ["sam@x", "s2", "mia@x"]]) {
      vi.mocked(auth).mockResolvedValue({ user: { name: "Sam", email, role: "user" } } as never);
      vi.mocked(getSessionUser).mockResolvedValue({ id: email, name: "Sam", email, role: "user", groups: [], levels: { ...levelsFor("user"), streams: "none" } });
      const body = await (await ask()).json();
      expect(body.nowPlaying.map((p: { id: string }) => p.id)).toEqual([id]);
      expect(body.nowPlaying[0].portalUser).toBe(email);
      expect(body.activeStreams).toBe(1);
      expect(JSON.stringify(body.nowPlaying)).not.toContain(other);
      expect(JSON.stringify(body)).not.toContain("sourceUserId");

      // With `streams` read the others arrive too, still without ids that aren't theirs.
      vi.mocked(getSessionUser).mockResolvedValue({ id: email, name: "Sam", email, role: "user", groups: [], levels: { ...levelsFor("user"), streams: "read", system: "write" } });
      const all = await (await ask()).json();
      expect(all.nowPlaying).toHaveLength(3);
      expect(JSON.stringify(all.nowPlaying)).not.toContain(other);
      expect(JSON.stringify(all)).not.toContain("sourceUserId");
    }
  });

  describe("with the tag of the last answer", () => {
    const as = (email: string, over: Partial<ReturnType<typeof levelsFor>> = {}) => {
      vi.mocked(auth).mockResolvedValue({ user: { name: "Mia", email, role: "user" } } as never);
      vi.mocked(getSessionUser).mockResolvedValue({ id: email, name: "Mia", email, role: "user", groups: [], levels: { ...levelsFor("user"), ...over } });
    };
    const plex = { id: "plex", name: "Plex", cat: "stream", host: "plex.test", beats: [] };
    const tagged = async () => (await ask()).headers.get("ETag")!;
    beforeEach(() => vi.mocked(getSnapshot).mockResolvedValue({ ...emptySnapshot(), services: [plex] } as never));

    it("answers 304 without a body to the same person with the same data", async () => {
      as("mia@x");
      const tag = await tagged();
      expect(tag).toMatch(/^"[\w-]{43}"$/);
      for (const sent of [tag, `W/${tag}`, `"other", ${tag}`]) {
        const res = await ask(sent);
        expect(res.status).toBe(304);
        expect(await res.text()).toBe("");
        expect(res.headers.get("ETag")).toBe(tag);
        expect(res.headers.get("Cache-Control")).toBe("no-store");
      }
      expect((await ask("*")).status).toBe(200);
    });

    it("never fits another person, even one who is sent exactly the same", async () => {
      as("mia@x");
      const first = await ask();
      as("sam@x");
      const second = await ask(first.headers.get("ETag")!);
      expect(second.status).toBe(200);
      expect(await second.text()).toBe(await first.text());
    });

    it("answers in full once the data, a level or a service's visibility changed", async () => {
      as("mia@x");
      const tag = await tagged();
      as("mia@x", { streams: "write" });
      const levels = await ask(tag);
      expect(levels.status).toBe(200);
      expect((await levels.json()).viewer.levels.streams).toBe("write");

      as("mia@x");
      vi.mocked(getServiceAccess).mockResolvedValueOnce(() => false);
      const hidden = await ask(tag);
      expect(hidden.status).toBe(200);
      expect((await hidden.json()).services).toEqual([]);

      expect((await ask(tag)).status).toBe(304);
      vi.mocked(getSnapshot).mockResolvedValue({ ...emptySnapshot(), services: [{ ...plex, name: "Plex 2" }] } as never);
      expect((await ask(tag)).status).toBe(200);
    });

    it("answers in full after a problem was dismissed in another tab", async () => {
      await ensureDb();
      await db.insert(schema.users).values({ id: "tab@x", name: "Mia", email: "tab@x", createdAt: new Date() });
      as("tab@x", { system: "write" });
      const tag = await tagged();
      const mine = { key: "disk:/data", tone: "warn", title: "/data is 93% full", at: "2026-10-12T10:00:00.000Z" };
      await db.insert(schema.preferences).values({ userId: "tab@x", dismissedProblems: JSON.stringify([mine]) });
      const res = await ask(tag);
      expect(res.status).toBe(200);
      expect((await res.json()).viewer.dismissed).toEqual([mine]);
    });

    it("401s without a session, whatever tag is sent", async () => {
      as("mia@x");
      const tag = await tagged();
      vi.mocked(auth).mockResolvedValue(null as never);
      expect((await ask(tag)).status).toBe(401);
    });
  });

  it("401s for anonymous guests", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    const res = await ask();
    expect(res.status).toBe(401);
  });
});