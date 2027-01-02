import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/data/snapshot", async () => {
  const { emptySnapshot } = await import("../snapshotFixture");
  return { getSnapshot: vi.fn(async () => emptySnapshot()) };
});
vi.mock("@/lib/integrations/clients", () => ({ overseerrSearch: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({ getServiceSecret: vi.fn(), mirrorUser: vi.fn(async () => {}) }));
vi.mock("@/lib/auth/sectionLevels", async () => ({ getSectionLevels: async () => (await import("../levels")).MEMBER_LEVELS }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/auth";
import { GET as snapshotGET } from "@/app/api/snapshot/route";
import { GET as discoverGET } from "@/app/api/discover/route";
import { GET as iconsGET } from "@/app/api/icons/route";

const asAnon = () => vi.mocked(auth).mockResolvedValue(null as never);
const asUser = () => vi.mocked(auth).mockResolvedValue({ user: { id: "u1", name: "User", email: "u@x" } } as never);

beforeEach(() => vi.clearAllMocks());

describe("API route auth gates", () => {
  it("/api/snapshot rejects anonymous", async () => {
    asAnon();
    const res = await snapshotGET(new Request("http://x/api/snapshot"));
    expect(res.status).toBe(401);
  });

  it("/api/snapshot allows authenticated user", async () => {
    asUser();
    const res = await snapshotGET(new Request("http://x/api/snapshot"));
    expect(res.status).toBe(200);
  });

  it("/api/discover rejects anonymous", async () => {
    asAnon();
    const req = new Request("http://localhost/api/discover?q=test");
    const res = await discoverGET({ url: req.url, nextUrl: new URL(req.url) } as never);
    expect(res.status).toBe(401);
  });

  it("/api/discover allows authenticated user", async () => {
    asUser();
    const req = new Request("http://localhost/api/discover?q=test");
    const res = await discoverGET({ url: req.url, nextUrl: new URL(req.url) } as never);
    expect(res.status).not.toBe(401);
  });

  it("/api/icons rejects anonymous", async () => {
    asAnon();
    const req = new Request("http://localhost/api/icons?q=test");
    const res = await iconsGET({ nextUrl: new URL(req.url) } as never);
    expect(res.status).toBe(401);
  });
});
