// The number on the navigation: its own route, checked like /api/downloads.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { levelsFor } from "../levels";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/media/downloads", () => ({ getDownloads: vi.fn() }));

import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { getDownloads } from "@/lib/media/downloads";
import { GET } from "@/app/api/downloads/stuck/route";

const signIn = (downloads: "none" | "read") => {
  vi.mocked(auth).mockResolvedValue({ user: { id: "u1" } } as never);
  vi.mocked(getSessionUser).mockResolvedValue({ id: "u1", role: "user", levels: { ...levelsFor("user"), downloads } } as never);
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getDownloads).mockResolvedValue({
    items: [{ state: "attention", title: "Secret" }, { state: "downloading" }, { state: "attention" }],
    sources: [],
    importedToday: 0,
  } as never);
});

describe("GET /api/downloads/stuck", () => {
  it("answers 401 without a session and 403 without the level, reading no queue", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await GET(new Request("http://aerie.example/api"))).status).toBe(401);
    signIn("none");
    expect((await GET(new Request("http://aerie.example/api"))).status).toBe(403);
    expect(getDownloads).not.toHaveBeenCalled();
  });

  it("gives the number of stuck downloads and nothing else", async () => {
    signIn("read");
    const res = await GET(new Request("http://aerie.example/api"));
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    expect(await res.json()).toEqual({ stuck: 2 });
  });
});
