import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// The real actions and Overseerr client; only the edges are stubbed, so the headers seen here are the sent ones.
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db/client", () => ({
  db: { select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ email: "a@x" }] }) }) }) },
  schema: { accountLinks: {}, users: {} },
}));
vi.mock("@/lib/db/bootstrap", () => ({ ensureDb: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/auth/requireAdmin", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/auth/overseerrAccount", () => ({ resolveOverseerrUserId: vi.fn(async () => ({ id: 7 })) }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceCredentials: vi.fn(async () => ({ baseUrl: "http://overseerr.test", apiKey: "key", insecureTls: false })),
  getServiceSecret: vi.fn(async () => "key"),
  getServiceConfigs: vi.fn(async () => []),
  getDeploymentSetting: vi.fn(async () => null),
}));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));

import { getSessionUser } from "@/lib/session";
import { ADMIN_LEVELS } from "@/lib/auth/sections";
import { submitRequest, editRequest } from "@/app/(portal)/requests/actions";
import { setUserOverseerrQuota } from "@/app/(portal)/admin/actions";

const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
  const path = new URL(url).pathname;
  if (init.method === "POST" && path === "/api/v1/request") return Response.json({ status: 2 });
  if (path === "/api/v1/request/9") return Response.json({ id: 9, status: 1, type: "movie", media: { tmdbId: 603 }, requestedBy: { id: 7 } });
  if (path === "/api/v1/movie/603") return Response.json({ id: 603, title: "A Film" });
  if (path === "/api/v1/user") return Response.json({ results: [{ id: 7, email: "a@x" }], pageInfo: { results: 1 } });
  if (path === "/api/v1/user/7/quota") return Response.json({ movie: { used: 0 }, tv: { used: 0 } });
  return Response.json({});
});

/** The headers of the one call that changed something. */
function sent(method: string, path: string): Record<string, string> {
  const calls = fetchMock.mock.calls.filter(([url, init]) => init.method === method && new URL(url).pathname === path);
  expect(calls).toHaveLength(1);
  return calls[0][1].headers as Record<string, string>;
}

beforeEach(() => {
  vi.mocked(getSessionUser).mockResolvedValue({ id: "a", email: "a@x", role: "admin", levels: ADMIN_LEVELS } as never);
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("what Overseerr is sent says it is JSON", () => {
  it("asking for a movie", async () => {
    expect(await submitRequest({ id: "603", kind: "movie" } as never, [])).toMatchObject({ ok: true });
    expect(sent("POST", "/api/v1/request")["Content-Type"]).toBe("application/json");
    for (const [, init] of fetchMock.mock.calls) {
      if (init.body === undefined) expect(init.headers).not.toHaveProperty("Content-Type");
    }
  });

  it("changing a request", async () => {
    expect(await editRequest("os-9", [])).toMatchObject({ ok: true });
    expect(sent("PUT", "/api/v1/request/9")["Content-Type"]).toBe("application/json");
  });

  it("saving a person's limits", async () => {
    await setUserOverseerrQuota("u1", { movieQuotaLimit: 3, movieQuotaDays: 7, tvQuotaLimit: 2, tvQuotaDays: 7 });
    expect(sent("POST", "/api/v1/user/7/settings/main")["Content-Type"]).toBe("application/json");
  });
});
