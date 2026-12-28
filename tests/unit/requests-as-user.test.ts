// The real submitRequest() against the real Overseerr client, with only fetch and storage stubbed:
// whose account a request is created as.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mockEnv } from "./clientsMocks";

const linkRows = vi.fn(async (): Promise<{ id: string }[]> => []);
vi.mock("@/lib/env", () => mockEnv());
vi.mock("@/lib/db/client", () => ({
  db: { select: () => ({ from: () => ({ where: () => ({ limit: () => linkRows() }) }) }) },
  schema: { accountLinks: {} },
}));
vi.mock("@/lib/db/bootstrap", () => ({ ensureDb: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceSecret: vi.fn(async () => "key"),
  getServiceCredentials: vi.fn(async () => ({ baseUrl: "http://overseerr:5055", apiKey: "key", insecureTls: false })),
  getDeploymentSetting: vi.fn(),
}));

import { getSessionUser } from "@/lib/session";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import { DEFAULT_SECTION_LEVELS } from "@/lib/db/defaults";
import { overseerrUsers } from "@/lib/integrations/clients";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { submitRequest, reviewRequest, editRequest, deleteRequest, getQualityProfiles } from "@/app/(portal)/requests/actions";

const movie = { id: "603", title: "The Matrix", kind: "movie" } as never;
const member = { id: "m", email: "Member@x", role: "user", levels: DEFAULT_SECTION_LEVELS.friends } as never;
const admin = { id: "a", email: "admin@nowhere", role: "admin", levels: ADMIN_LEVELS } as never;
const NO_ACCOUNT = { ok: false, message: "No request account is linked to you. Please ask the administrator." };
const UNREACHABLE = { ok: false, message: "Your request account could not be checked. Please try again." };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const quota = { limit: 5, days: 7, used: 0, remaining: 5, restricted: false };

/** Pages of /api/v1/user; a `null` page answers 500. */
let userPages: ({ id: number; email: string }[] | null)[];
const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
  const url = new URL(input);
  if (url.pathname === "/api/v1/user") {
    const skip = Number(url.searchParams.get("skip"));
    let seen = 0;
    for (const page of userPages) {
      if (seen === skip) {
        if (!page) return json({}, 500);
        const total = userPages.reduce((n, p) => n + (p?.length ?? 1), 0);
        return json({ pageInfo: { results: total }, results: page });
      }
      seen += page?.length ?? 1;
    }
    return json({ pageInfo: { results: seen }, results: [] });
  }
  if (url.pathname.endsWith("/quota")) return json({ movie: quota, tv: quota });
  if (url.pathname === "/api/v1/request" && init?.method === "POST") return json({ status: 1 }, 201);
  if (url.pathname === "/api/v1/request/9") return json({ id: 9, status: 1, requestedBy: { id: 99, email: "member@x" }, media: {} });
  return json({});
});
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
const header = (init: RequestInit | undefined, name: string) => (init?.headers as Record<string, string>)[name];

beforeEach(() => {
  vi.clearAllMocks();
  clearTtlCache();
  linkRows.mockResolvedValue([]);
  userPages = [[{ id: 1, email: "owner@x" }, { id: 7, email: "member@x" }]];
  vi.mocked(getSessionUser).mockResolvedValue(member);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("submitRequest as the requester", () => {
  it("creates a matched member's request as their own account; status 1 needs approval", async () => {
    expect(await submitRequest(movie, [])).toEqual({ ok: true, autoApproved: false, message: 'Requested "The Matrix"' });
    expect(posts()).toHaveLength(1);
    const [, init] = posts()[0];
    expect(header(init, "X-API-User")).toBe("7");
    expect(JSON.parse(init!.body as string)).not.toHaveProperty("userId");
  });

  it("uses the linked account over the e-mail match", async () => {
    linkRows.mockResolvedValue([{ id: "12" }]);
    await submitRequest(movie, []);
    expect(header(posts()[0][1], "X-API-User")).toBe("12");
  });

  it("finds a member on a later page of users", async () => {
    userPages = [[{ id: 1, email: "owner@x" }], [{ id: 205, email: "member@x" }]];
    await submitRequest(movie, []);
    expect(header(posts()[0][1], "X-API-User")).toBe("205");
  });

  it("creates nothing for a member without an account", async () => {
    userPages = [[{ id: 1, email: "owner@x" }]];
    expect(await submitRequest(movie, [])).toEqual(NO_ACCOUNT);
    expect(posts()).toHaveLength(0);
  });

  it("creates nothing when the user list fails", async () => {
    userPages = [null];
    expect(await submitRequest(movie, [])).toEqual(UNREACHABLE);
    expect(posts()).toHaveLength(0);
  });

  it("creates nothing when the account link can't be read, even with an e-mail match", async () => {
    linkRows.mockRejectedValue(new Error("db locked"));
    expect(await submitRequest(movie, [])).toEqual(UNREACHABLE);
    expect(posts()).toHaveLength(0);
  });

  it("lets an admin without an account request with the bare API key", async () => {
    vi.mocked(getSessionUser).mockResolvedValue(admin);
    expect(await submitRequest(movie, [])).toMatchObject({ ok: true });
    expect(posts()).toHaveLength(1);
    expect(header(posts()[0][1], "X-API-User")).toBeUndefined();
  });

  it("still lets the owner by e-mail cancel when the user list fails", async () => {
    userPages = [null];
    expect(await deleteRequest("os-9")).toEqual({ ok: true, message: "Request cancelled" });
  });
});

describe("overseerrUsers paging", () => {
  it("fails as a whole when a later page fails, and caches nothing", async () => {
    userPages = [[{ id: 1, email: "owner@x" }], null];
    await expect(overseerrUsers()).rejects.toThrow("HTTP 500");
    userPages = [[{ id: 1, email: "owner@x" }], [{ id: 2, email: "b@x" }]];
    expect((await overseerrUsers()).map((u) => u.id)).toEqual([1, 2]);
  });

  it("stops on an empty page when there is no pageInfo", async () => {
    fetchMock.mockResolvedValueOnce(json({ results: [{ id: 1 }] })).mockResolvedValueOnce(json({ results: [] }));
    expect(await overseerrUsers()).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects an answer that isn't a user list", async () => {
    fetchMock.mockResolvedValueOnce(json({ message: "nope" }));
    await expect(overseerrUsers()).rejects.toThrow("no results");
  });

  it("gives up on a list that never ends", async () => {
    fetchMock.mockImplementation(async () => json({ results: [{ id: 1 }] }));
    await expect(overseerrUsers()).rejects.toThrow("did not end");
  });
});

describe("without the section level", () => {
  const nobody = { id: "g", email: "member@x", role: "user", levels: NO_LEVELS } as never;

  it("refuses every request and review action and sends nothing upstream", async () => {
    vi.mocked(getSessionUser).mockResolvedValue(nobody);
    expect(await submitRequest(movie, [])).toEqual({ ok: false, message: "You don't have permission to request titles." });
    expect(await reviewRequest("os-9", "approve", "note", 1)).toEqual({ ok: false, message: "You don't have permission to approve or decline requests." });
    expect(await editRequest("os-9", [1])).toEqual({ ok: false, message: "You don't have permission to change requests." });
    expect(await deleteRequest("os-9")).toEqual({ ok: false, message: "You don't have permission to cancel requests." });
    expect(await getQualityProfiles("movie")).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not let `requests` write approve", async () => {
    expect(await reviewRequest("os-9", "approve")).toMatchObject({ ok: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lets a member with `approvals` write approve", async () => {
    vi.mocked(getSessionUser).mockResolvedValue({ id: "m", role: "user", levels: { ...NO_LEVELS, approvals: "write" } } as never);
    expect(await reviewRequest("os-9", "approve")).toEqual({ ok: true, message: "Request approved" });
    expect(posts()).toHaveLength(1);
  });
});
