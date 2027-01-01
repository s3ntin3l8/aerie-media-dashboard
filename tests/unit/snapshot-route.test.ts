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

    const res = await GET();
    expect(await res.json()).toEqual({ ...snap, viewer: { role: "admin", levels: levelsFor("admin"), dismissed: [] } });
  });

  it("sends a member only their own requests and nobody else's name or email", async () => {
    vi.mocked(auth).mockResolvedValue(member as never);
    vi.mocked(getSnapshot).mockResolvedValue(snap as never);

    const res = await GET();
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

    expect((await (await GET()).json()).viewer).toEqual({ role: "user", levels });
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
    expect((await (await GET()).json()).viewer.dismissed).toEqual([mine]);

    vi.mocked(getSessionUser).mockResolvedValueOnce({ ...user, levels: { ...levelsFor("user"), system: "read" } });
    expect((await (await GET()).json()).viewer).not.toHaveProperty("dismissed");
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
      const body = await (await GET()).json();
      expect(body.nowPlaying.map((p: { id: string }) => p.id)).toEqual([id]);
      expect(body.nowPlaying[0].portalUser).toBe(email);
      expect(body.activeStreams).toBe(1);
      expect(JSON.stringify(body.nowPlaying)).not.toContain(other);
      expect(JSON.stringify(body)).not.toContain("sourceUserId");

      // With `streams` read the others arrive too, still without ids that aren't theirs.
      vi.mocked(getSessionUser).mockResolvedValue({ id: email, name: "Sam", email, role: "user", groups: [], levels: { ...levelsFor("user"), streams: "read", system: "write" } });
      const all = await (await GET()).json();
      expect(all.nowPlaying).toHaveLength(3);
      expect(JSON.stringify(all.nowPlaying)).not.toContain(other);
      expect(JSON.stringify(all)).not.toContain("sourceUserId");
    }
  });

  it("401s for anonymous guests", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    const res = await GET();
    expect(res.status).toBe(401);
  });
});