// Removing an approved request: the real action, permission check, client and log.
// Only `fetch`, the session and the DB-backed lookups are stubbed.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";

const logged = vi.hoisted(() => [] as Record<string, unknown>[]);
const arr = vi.hoisted(() => ({ movies: null as unknown, series: null as unknown }));
vi.mock("@/lib/media/requestFacts", () => ({ movieFacts: async () => arr.movies, seriesFacts: async () => arr.series }));
const viewer = vi.hoisted(() => ({ user: null as unknown as { id: string; name: string; email: string; role: string; levels: SectionLevels } }));
vi.mock("@/lib/db/client", () => ({
  db: {
    insert: () => ({ values: async (row: Record<string, unknown>) => void logged.push(row) }),
    delete: () => ({ where: async () => {} }),
  },
  schema: { actionLog: { id: "id" } },
}));
vi.mock("@/lib/db/bootstrap", () => ({ ensureDb: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn(async () => viewer.user) }));
vi.mock("@/lib/auth/overseerrAccount", () => ({ resolveOverseerrUserId: vi.fn(async () => ({ id: 5 })) }));
vi.mock("@/lib/integrations/clients/knownTitle", () => ({ knownTitle: () => "Under the Tin Moon" }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceSecret: vi.fn(async () => "key"),
  getServiceCredentials: vi.fn(async () => ({ baseUrl: "http://overseerr:5055", apiKey: "key", insecureTls: false })),
}));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));

import { deleteRequest, editRequest } from "@/app/(portal)/requests/actions";

const APPROVER: Partial<SectionLevels> = { approvals: "read", library: "write" };
const as = (levels: Partial<SectionLevels>, role = "user") => {
  viewer.user = { id: "m", name: "Mira", email: "m@x", role, levels: { ...NO_LEVELS, ...levels } };
};

const originalFetch = globalThis.fetch;
let request: { status: number; media: { status: number; tmdbId: number }; type: string };
let found: boolean;
let deleteStatus: number;
const deletes = () => vi.mocked(globalThis.fetch).mock.calls.filter(([, init]) => init?.method === "DELETE");

beforeEach(() => {
  logged.length = 0;
  arr.movies = null;
  arr.series = null;
  found = true;
  deleteStatus = 204;
  request = { status: 2, type: "movie", media: { status: 3, tmdbId: 9110 } };
  globalThis.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
    if (init?.method === "DELETE") return new Response(null, { status: deleteStatus });
    if (!found) return new Response(null, { status: 404 });
    return Response.json({ id: 14, ...request, requestedBy: { id: 4, email: "other@x" } });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("removing another person's approved request", () => {
  it("removes it with `approvals` read and `library` write, without `requests` write, and logs it", async () => {
    as(APPROVER);
    expect(await deleteRequest("os-14")).toEqual({ ok: true, message: "Request removed" });
    expect(deletes()).toHaveLength(1);
    expect(logged).toEqual([expect.objectContaining({ action: "Remove request", serviceId: "overseerr", target: "Under the Tin Moon", userName: "Mira", ok: true })]);
  });

  it("logs a removal that failed and keeps the reason from a non-admin", async () => {
    as(APPROVER);
    deleteStatus = 500;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await deleteRequest("os-14")).toEqual({ ok: false, message: "The request could not be removed. Please try again." });
    expect(logged).toEqual([expect.objectContaining({ action: "Remove request", ok: false })]);
    warn.mockRestore();
  });

  it.each<[string, Partial<SectionLevels>]>([
    ["without `library` write", { approvals: "write", library: "read", requests: "write" }],
    ["without `approvals` read", { library: "write", requests: "write" }],
  ])("is refused %s", async (_name, levels) => {
    as(levels);
    expect((await deleteRequest("os-14")).ok).toBe(false);
    expect(deletes()).toHaveLength(0);
    expect(logged).toHaveLength(0);
  });

  it("is refused while the request waits", async () => {
    as({ ...APPROVER, requests: "write" });
    request = { status: 1, type: "movie", media: { status: 2, tmdbId: 9110 } };
    expect(await deleteRequest("os-14")).toEqual({ ok: false, message: "forbidden" });
    expect(deletes()).toHaveLength(0);
  });

  it.each([
    ["here", { status: 2, type: "movie", media: { status: 5, tmdbId: 1 } }],
    ["declined", { status: 3, type: "movie", media: { status: 1, tmdbId: 1 } }],
    ["partly here", { status: 2, type: "tv", media: { status: 4, tmdbId: 1 } }],
  ])("is refused when the title is %s", async (_name, now) => {
    as(APPROVER);
    request = now;
    expect((await deleteRequest("os-14")).ok).toBe(false);
    expect(deletes()).toHaveLength(0);
  });

  it.each([
    ["a movie's file", { type: "movie", media: { status: 3, tmdbId: 9110 } }],
    ["a series' episodes", { type: "tv", media: { status: 3, tmdbId: 9110 } }],
  ])("is refused when the library already has %s, except for those who could remove it before", async (_name, now) => {
    arr.movies = new Map([[9110, { hasFile: true }]]);
    arr.series = [{ id: 1, tmdbId: 9110, seasons: [{ season: 1, have: 2, total: 8 }] }];
    request = { status: 2, ...now };
    as(APPROVER);
    expect(await deleteRequest("os-14")).toEqual({ ok: false, message: "Some of this is already here, so the request can't be removed." });
    expect(deletes()).toHaveLength(0);

    // Their own request, and an admin.
    as({ requests: "write", library: "write" });
    viewer.user.email = "other@x";
    expect(await deleteRequest("os-14")).toEqual({ ok: true, message: "Request removed" });
    as({ requests: "write", library: "write" }, "admin");
    expect(await deleteRequest("os-14")).toEqual({ ok: true, message: "Request removed" });
    expect(deletes()).toHaveLength(2);
  });

  it("says so when it was already removed", async () => {
    as(APPROVER);
    found = false;
    expect(await deleteRequest("os-14")).toEqual({ ok: true, message: "That request was already removed." });
    expect(deletes()).toHaveLength(0);
  });

  it("does not let them change it", async () => {
    as({ ...APPROVER, requests: "write" });
    request = { status: 1, type: "movie", media: { status: 2, tmdbId: 9110 } };
    expect(await editRequest("os-14", [])).toEqual({ ok: false, message: "forbidden" });
  });
});

describe("one's own waiting request", () => {
  it("is cancelled without an entry in the log", async () => {
    as({ requests: "write" });
    viewer.user.email = "other@x";
    request = { status: 1, type: "movie", media: { status: 2, tmdbId: 9110 } };
    expect(await deleteRequest("os-14")).toEqual({ ok: true, message: "Request cancelled" });
    expect(logged).toHaveLength(0);
  });
});
