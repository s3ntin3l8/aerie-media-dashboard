import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Real action, real Overseerr client, real fetchJson: only `fetch` and the DB-backed
// lookups are stubbed. Mocking overseerrDeleteRequest would hide the empty-204 handling.
vi.mock("@/lib/db/client", () => ({ db: {}, schema: {} }));
vi.mock("@/lib/db/bootstrap", () => ({ ensureDb: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn(async () => ({ id: "a", email: "a@x", role: "admin", levels: { requests: "write" } })) }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceSecret: vi.fn(async () => "key"),
  getServiceCredentials: vi.fn(async () => ({ baseUrl: "http://overseerr:5055", apiKey: "key", insecureTls: false })),
}));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));

import { deleteRequest } from "@/app/(portal)/requests/actions";

const originalFetch = globalThis.fetch;
let deleteResponse: Response;

beforeEach(() => {
  globalThis.fetch = vi.fn(async (_url: unknown, init?: RequestInit) =>
    init?.method === "DELETE" ? deleteResponse : Response.json({ id: 9, status: 1, media: { status: 2 } }),
  ) as typeof fetch;
});

afterEach(() => { globalThis.fetch = originalFetch; });

describe("deleteRequest against Overseerr", () => {
  it("reports success for a 204 with no body", async () => {
    deleteResponse = new Response(null, { status: 204 });
    expect(await deleteRequest("os-9")).toEqual({ ok: true, message: "Request cancelled" });
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "http://overseerr:5055/api/v1/request/9",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("reports Overseerr's own reason when the delete is refused", async () => {
    deleteResponse = Response.json({ message: "You do not have permission to delete this request." }, { status: 401 });
    expect(await deleteRequest("os-9")).toEqual({ ok: false, message: "You do not have permission to delete this request." });
  });

  it("falls back to the generic message when the error has no body", async () => {
    deleteResponse = new Response(null, { status: 500 });
    expect(await deleteRequest("os-9")).toEqual({
      ok: false,
      message: "[overseerr] HTTP 500 for http://overseerr:5055/api/v1/request/9",
    });
  });
});
