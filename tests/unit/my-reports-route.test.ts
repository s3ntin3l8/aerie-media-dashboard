import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/issues/reports", () => ({ getMyReports: vi.fn(async () => ({ reports: [], ok: true, linked: true })) }));

import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { getMyReports } from "@/lib/issues/reports";
import { NO_LEVELS } from "@/lib/auth/sections";
import { GET } from "@/app/api/issues/mine/route";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(auth).mockResolvedValue({ user: {} } as never);
  vi.mocked(getSessionUser).mockResolvedValue({ id: "m", levels: { ...NO_LEVELS, requests: "read" } } as never);
});

describe("GET /api/issues/mine", () => {
  it("needs a session and `requests` read", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await GET(new Request("http://aerie.example/api"))).status).toBe(401);
    vi.mocked(auth).mockResolvedValue({ user: {} } as never);
    vi.mocked(getSessionUser).mockResolvedValue({ id: "m", levels: NO_LEVELS } as never);
    expect((await GET(new Request("http://aerie.example/api"))).status).toBe(403);
    expect(getMyReports).not.toHaveBeenCalled();
  });

  it("answers with the person's own reports, not cached", async () => {
    const res = await GET(new Request("http://aerie.example/api"));
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ reports: [], ok: true, linked: true });
    expect(getMyReports).toHaveBeenCalledWith(expect.objectContaining({ id: "m" }));
  });
});
