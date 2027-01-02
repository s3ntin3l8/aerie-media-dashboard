import { describe, it, expect, vi, beforeEach } from "vitest";

const auth = vi.fn();
const session = vi.fn();
const read = vi.fn(async (_user: unknown) => ({ items: [], ok: true, linked: true }));
vi.mock("@/auth", () => ({ auth: () => auth() }));
vi.mock("@/lib/session", () => ({ getSessionUser: () => session() }));
vi.mock("@/lib/media/myRequests", () => ({ getMyRequests: (u: unknown) => read(u) }));

import { GET } from "@/app/api/requests/mine/route";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";

beforeEach(() => vi.clearAllMocks());

describe("GET /api/requests/mine", () => {
  it("needs a session and `requests` read", async () => {
    auth.mockResolvedValue(null);
    expect((await GET(new Request("http://aerie.example/api"))).status).toBe(401);
    auth.mockResolvedValue({ user: {} });
    session.mockResolvedValue({ levels: NO_LEVELS });
    expect((await GET(new Request("http://aerie.example/api"))).status).toBe(403);
    expect(read).not.toHaveBeenCalled();
  });

  it("answers for the session's user and is not cached", async () => {
    auth.mockResolvedValue({ user: {} });
    const user = { id: "u", levels: ADMIN_LEVELS };
    session.mockResolvedValue(user);
    const res = await GET(new Request("http://aerie.example/api"));
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    expect(read).toHaveBeenCalledWith(user);
  });
});
