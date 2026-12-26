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

import { auth } from "@/auth";
import { getSnapshot } from "@/lib/data/snapshot";
import { GET } from "@/app/api/snapshot/route";

beforeEach(() => vi.clearAllMocks());

// Sessions carry no `id` (auth.ts never sets one), so the portal id is the email.
const member = { user: { name: "Mia", email: "mia@x", role: "user" } };
const admin = { user: { name: "Admin", email: "admin@x", role: "admin" } };
const snap = {
  services: [],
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
    expect(await res.json()).toEqual(snap);
  });

  it("sends a member only their own requests and nobody else's name or email", async () => {
    vi.mocked(auth).mockResolvedValue(member as never);
    vi.mocked(getSnapshot).mockResolvedValue(snap as never);

    const res = await GET();
    const body = await res.json();
    expect(body.requests).toEqual([{ id: "mine", portalUser: "mia@x", requesterName: "Mia" }]);
    expect(body.nowPlaying).toEqual([]);
    expect(body.activeStreams).toBe(2);
    expect(JSON.stringify([body.requests, body.nowPlaying])).not.toMatch(/Sam|Ada|Ghost|sam@|ghost@/);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("401s for anonymous guests", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    const res = await GET();
    expect(res.status).toBe(401);
  });
});