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
  getServiceConfigs: vi.fn(async () => []),
  getServiceCredentials: vi.fn(async () => ({ baseUrl: "http://overseerr:5055", apiKey: "key", insecureTls: false })),
  getDeploymentSetting: vi.fn(),
}));

import { getSessionUser } from "@/lib/session";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import { DEFAULT_SECTION_LEVELS } from "@/lib/db/defaults";
import { overseerrUsers } from "@/lib/integrations/clients";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { submitRequest, reviewRequest, editRequest, deleteRequest, getQualityProfiles, getRequestOptions } from "@/app/(portal)/requests/actions";

const movie = { id: "603", title: "The Matrix", kind: "movie" } as never;
const member = { id: "m", email: "Member@x", role: "user", levels: DEFAULT_SECTION_LEVELS.friends } as never;
const admin = { id: "a", email: "admin@nowhere", role: "admin", levels: ADMIN_LEVELS } as never;
const NO_ACCOUNT = { ok: false, message: "No request account is linked to you. Please ask the administrator." };
const UNREACHABLE = { ok: false, message: "Your request account could not be checked. Please try again." };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const quota = { limit: 5, days: 7, used: 0, remaining: 5, restricted: false };
/** The limit, the series (/tv/1399) and the movie as Overseerr has them; each test may change them. */
let tvQuota: typeof quota | null;
let tvInfo: Record<string, unknown>;
let movieInfo: Record<string, unknown> | undefined;
let pending: { seasons: number[]; type: "tv" | "movie"; createdAt?: string };
let createdStatus: number;
const seasonList = [0, 1, 2, 3, 4].map((seasonNumber) => ({ seasonNumber, episodeCount: 8 }));

/** Pages of /api/v1/user; a `null` page answers 500. */
let userPages: ({ id: number; email: string }[] | null)[];
async function upstream(input: string, init?: RequestInit): Promise<Response> {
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
  if (url.pathname.endsWith("/quota")) return tvQuota ? json({ movie: tvQuota, tv: tvQuota }) : json({}, 500);
  if (url.pathname === "/api/v1/movie/603") return json({ title: "The Matrix", releaseDate: "1999-03-31", mediaInfo: movieInfo });
  if (url.pathname === "/api/v1/tv/1399") return json({ name: "Thrones", firstAirDate: "2011-04-17", seasons: seasonList, mediaInfo: tvInfo });
  if (url.pathname === "/api/v1/request" && init?.method === "POST") return json({ status: createdStatus }, 201);
  if (url.pathname === "/api/v1/request/9") {
    return json({
      id: 9, type: pending.type, status: 1, createdAt: pending.createdAt ?? new Date().toISOString(), requestedBy: { id: 99, email: "member@x" },
      seasons: pending.seasons.map((seasonNumber) => ({ seasonNumber })),
      media: { tmdbId: pending.type === "tv" ? 1399 : 603, status: 2 },
    });
  }
  return json({});
}
const fetchMock = vi.fn(upstream);
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
const header = (init: RequestInit | undefined, name: string) => (init?.headers as Record<string, string>)[name];

beforeEach(() => {
  vi.clearAllMocks();
  clearTtlCache();
  linkRows.mockResolvedValue([]);
  tvQuota = quota;
  tvInfo = {};
  movieInfo = undefined;
  pending = { type: "tv", seasons: [2] };
  createdStatus = 1;
  userPages = [[{ id: 1, email: "owner@x" }, { id: 7, email: "member@x" }]];
  vi.mocked(getSessionUser).mockResolvedValue(member);
  fetchMock.mockImplementation(upstream);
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

const series = { id: "1399", title: "made up in the browser", kind: "series" } as never;
const body = () => JSON.parse(posts().at(-1)![1]!.body as string);

describe("what can be asked for is checked again on the server", () => {
  it("sends the chosen seasons and says whether Overseerr approved it", async () => {
    expect(await submitRequest(series, [3, 1, 1, 0])).toEqual({ ok: true, autoApproved: false, message: 'Requested "Thrones"' });
    expect(body()).toEqual({ mediaType: "tv", mediaId: 1399, seasons: [0, 1, 3] });
    createdStatus = 2;
    expect(await submitRequest(series, [4])).toMatchObject({ ok: true, autoApproved: true });
  });

  it.each([
    ["no season (not 'all')", [], "Choose at least one season."],
    ["a season that doesn't exist", [9], "One of those seasons doesn’t exist."],
    ["a season already here", [1], "Season 1 is already here."],
    ["a season partly here", [2], "Season 2 is partly here."],
    ["a season someone asked for", [3], "Season 3 has already been asked for."],
    ["a season waiting in the media state", [4], "Season 4 has already been asked for."],
  ])("refuses %s", async (_name, seasons, message) => {
    tvInfo = {
      status: 4,
      seasons: [{ seasonNumber: 1, status: 5 }, { seasonNumber: 2, status: 4 }, { seasonNumber: 4, status: 2 }],
      requests: [
        { id: 1, status: 1, seasons: [{ seasonNumber: 3 }] },
        // Declined, finished and 4K requests don't hold a season.
        { id: 2, status: 3, seasons: [{ seasonNumber: 0 }] },
      ],
    };
    expect(await submitRequest(series, seasons)).toEqual({ ok: false, message });
    expect(posts()).toHaveLength(0);
  });

  it("refuses every season of a series that is wholly here", async () => {
    tvInfo = { status: 5 };
    expect(await submitRequest(series, [1])).toEqual({ ok: false, message: "Season 1 is already here." });
  });

  it("refuses more seasons than the limit leaves", async () => {
    tvQuota = { ...quota, limit: 3, used: 1 };
    expect(await submitRequest(series, [1, 2, 3])).toEqual({ ok: false, message: "You have 2 seasons left this week. Choose fewer seasons." });
    expect(posts()).toHaveLength(0);
  });

  it("does not take a failed read of the limit for no limit", async () => {
    tvQuota = null;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await submitRequest(series, [1])).toEqual({ ok: false, message: "The request could not be sent. Please try again." });
    expect(posts()).toHaveLength(0);
  });

  it.each([
    [{ status: 5 }, "“The Matrix” is already here."],
    [{ status: 3 }, "“The Matrix” has already been asked for."],
  ])("refuses a movie that is %o", async (info, message) => {
    movieInfo = info;
    expect(await submitRequest(movie, [])).toEqual({ ok: false, message });
    expect(posts()).toHaveLength(0);
  });

  it("refuses anything that isn't a title id and kind", async () => {
    for (const bad of [{ id: "x", kind: "movie" }, { id: "-1", kind: "movie" }, { id: "1", kind: "music" }]) {
      expect(await submitRequest(bad as never, [1])).toEqual({ ok: false, message: "That title can’t be requested." });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("drops a friend's quality profile and keeps one from someone with `library` write", async () => {
    await submitRequest(series, [1], "4");
    expect(body()).not.toHaveProperty("profileId");
    vi.mocked(getSessionUser).mockResolvedValue(admin);
    await submitRequest(series, [2], "4");
    expect(body()).toMatchObject({ profileId: 4 });
    expect(await getQualityProfiles("movie")).not.toEqual([]);
    vi.mocked(getSessionUser).mockResolvedValue(member);
    expect(await getQualityProfiles("movie")).toEqual([]);
  });

  it("lets two requests sent at once through only as far as the limit goes", async () => {
    tvQuota = { ...quota, limit: 1 };
    const first = submitRequest(series, [1]);
    const second = submitRequest(series, [2]);
    // Overseerr counts the first one before the second is checked.
    fetchMock.mockImplementation(async (input, init) => {
      const res = await upstream(input, init);
      if (init?.method === "POST") tvQuota = { ...quota, limit: 1, used: 1 };
      return res;
    });
    expect(await first).toMatchObject({ ok: true });
    expect(await second).toMatchObject({ ok: false });
    expect(posts()).toHaveLength(1);
  });
});

describe("editRequest follows the same rules", () => {
  const put = () => fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");

  it("keeps the request's own seasons open and doesn't count them twice", async () => {
    tvQuota = { ...quota, limit: 2, used: 1 };
    tvInfo = { requests: [{ id: 9, status: 1, seasons: [{ seasonNumber: 2 }] }], seasons: [{ seasonNumber: 2, status: 2 }] };
    expect(await editRequest("os-9", [1, 2])).toEqual({ ok: true, message: "Request updated" });
    expect(JSON.parse(put()![1]!.body as string)).toEqual({ mediaType: "tv", seasons: [1, 2] });
  });

  it.each([
    [[], "Choose at least one season."],
    [[3], "Season 3 has already been asked for."],
    [[1, 2, 4], "You have 2 seasons left this week. Choose fewer seasons."],
  ])("refuses %j", async (seasons, message) => {
    tvQuota = { ...quota, limit: 2, used: 1 };
    tvInfo = { requests: [{ id: 9, status: 1, seasons: [{ seasonNumber: 2 }] }, { id: 8, status: 2, seasons: [{ seasonNumber: 3 }] }] };
    expect(await editRequest("os-9", seasons)).toEqual({ ok: false, message });
    expect(put()).toBeUndefined();
  });

  it("keeps the seasons of a request older than the limit's period, but counts added ones", async () => {
    pending = { type: "tv", seasons: [1, 2], createdAt: "2020-01-01T00:00:00Z" };
    tvQuota = { ...quota, limit: 2, used: 2, restricted: true };
    expect(await editRequest("os-9", [1, 3])).toMatchObject({ ok: false, message: expect.stringContaining("no seasons left") });
    expect(await editRequest("os-9", [1])).toMatchObject({ ok: true });
  });

  it("changes only the quality of a movie, and only for `library` write", async () => {
    pending = { type: "movie", seasons: [] };
    vi.mocked(getSessionUser).mockResolvedValue(admin);
    expect(await editRequest("os-9", [], "4")).toMatchObject({ ok: true });
    expect(JSON.parse(put()![1]!.body as string)).toEqual({ mediaType: "movie", profileId: 4 });
  });
});

describe("getRequestOptions", () => {
  it("reads the title, its season states and the limit", async () => {
    tvQuota = { ...quota, limit: 10, used: 3 };
    tvInfo = { seasons: [{ seasonNumber: 1, status: 5 }] };
    const o = await getRequestOptions({ tmdbId: 1399, kind: "series" });
    expect(o).toMatchObject({ status: "ready", title: "Thrones", year: 2011, quota: { limit: 10, used: 3, left: 7, days: 7 }, own: [] });
    expect(o.status === "ready" && o.seasons.map((s) => [s.number, s.blocked])).toEqual([[1, "here"], [2, undefined], [3, undefined], [4, undefined], [0, undefined]]);
  });

  it("has no quota without a limit", async () => {
    tvQuota = { ...quota, limit: 0 };
    expect(await getRequestOptions({ tmdbId: 1399, kind: "series" })).toMatchObject({ status: "ready", quota: null });
  });

  it("says when no account is linked, and when it couldn't be checked", async () => {
    userPages = [[{ id: 1, email: "owner@x" }]];
    expect(await getRequestOptions({ tmdbId: 1399, kind: "series" })).toEqual({ status: "no-account" });
    clearTtlCache();
    userPages = [null];
    expect(await getRequestOptions({ tmdbId: 1399, kind: "series" })).toEqual({ status: "failed", message: "Your request account could not be checked. Please try again." });
  });

  it("fails, in plain words, when the limit can't be read", async () => {
    tvQuota = null;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await getRequestOptions({ tmdbId: 1399, kind: "series" })).toEqual({ status: "failed", message: "That couldn’t be checked right now. Please try again." });
  });

  it("opens a request to change with its own seasons", async () => {
    tvInfo = { requests: [{ id: 9, status: 1, seasons: [{ seasonNumber: 2 }] }] };
    const o = await getRequestOptions({ requestId: "os-9" });
    expect(o).toMatchObject({ status: "ready", tmdbId: 1399, kind: "series", own: [2] });
  });

  it("opens nothing for someone else's request or without the level", async () => {
    vi.mocked(getSessionUser).mockResolvedValue({ id: "z", email: "z@x", role: "user", levels: DEFAULT_SECTION_LEVELS.friends } as never);
    expect(await getRequestOptions({ requestId: "os-9" })).toEqual({ status: "failed", message: "You can’t change this request." });
    vi.mocked(getSessionUser).mockResolvedValue({ id: "g", role: "user", levels: NO_LEVELS } as never);
    fetchMock.mockClear();
    expect(await getRequestOptions({ tmdbId: 1399, kind: "series" })).toMatchObject({ status: "failed" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
