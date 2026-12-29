import { describe, it, expect, vi, beforeEach } from "vitest";

const linkRows = vi.fn(async (): Promise<{ id: string }[]> => []);
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn(async () => () => true) }));
vi.mock("@/lib/db/client", () => ({
  db: { select: () => ({ from: () => ({ where: () => ({ limit: () => linkRows() }) }) }) },
  schema: { accountLinks: {} },
}));
vi.mock("@/lib/db/bootstrap", () => ({ ensureDb: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(async () => []), getServiceSecret: vi.fn() }));
vi.mock("@/lib/integrations/clients/overseerr-title", () => ({ overseerrTitle: vi.fn() }));
vi.mock("@/lib/integrations/clients", () => ({
  overseerrCreateRequest: vi.fn(),
  overseerrDeleteRequest: vi.fn(),
  overseerrEditRequest: vi.fn(),
  overseerrRequestDetails: vi.fn(),
  overseerrReview: vi.fn(),
  overseerrComment: vi.fn(),
  overseerrUsers: vi.fn(async () => []),
  overseerrUserQuota: vi.fn(),
  overseerrMovieProfiles: vi.fn(),
  overseerrTvProfiles: vi.fn(),
  overseerrWatchlist: vi.fn(),
  overseerrMediaByTmdb: vi.fn(),
  sonarrSeasonQuality: vi.fn(),
  sonarrSeriesMeta: vi.fn(),
  radarrMovieMeta: vi.fn(),
  tautulliShowTmdb: vi.fn(),
  matchOverseerrUserId: vi.fn(() => undefined),
  bustCache: vi.fn(),
  watchlistCacheKey: (id: number) => `overseerr:watchlist:${id}`,
}));

import { getSessionUser } from "@/lib/session";
import { ADMIN_LEVELS } from "@/lib/auth/sections";
import { DEFAULT_SECTION_LEVELS } from "@/lib/db/defaults";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import * as C from "@/lib/integrations/clients";
import { overseerrTitle } from "@/lib/integrations/clients/overseerr-title";
import { submitRequest, reviewRequest, deleteRequest, editRequest, getQualityProfiles } from "@/app/(portal)/requests/actions";

const session = vi.mocked(getSessionUser);
const secret = vi.mocked(getServiceSecret);
const movie = { id: "603", title: "The Matrix", kind: "movie" } as never;
const admin = { id: "a", email: "a@x", role: "admin", levels: ADMIN_LEVELS } as never;
const member = { id: "m", email: "m@x", role: "user", levels: DEFAULT_SECTION_LEVELS.friends } as never;

beforeEach(() => {
  vi.clearAllMocks();
  secret.mockResolvedValue("secret"); // overseerrOn = true by default
  session.mockResolvedValue(member);
  vi.mocked(C.matchOverseerrUserId).mockReturnValue(undefined);
  vi.mocked(overseerrTitle).mockResolvedValue({ title: "The Matrix", seasons: [{ seasonNumber: 1 }, { seasonNumber: 2 }], seasonStatus: new Map(), requests: [] });
  vi.mocked(C.overseerrUserQuota).mockResolvedValue({ movie: { limit: null, used: 0, days: 7 }, tv: { limit: null, used: 0, days: 7 } } as never);
});

describe("submitRequest", () => {
  it("sends nothing when Overseerr is off, and says so", async () => {
    secret.mockResolvedValue(null);
    expect(await submitRequest(movie, [])).toEqual({ ok: false, message: "Requests aren’t set up." });
    expect(await editRequest("os-3", [1])).toEqual({ ok: false, message: "Requests aren’t set up." });
  });

  it("creates a request; status 2 = auto-approved", async () => {
    vi.mocked(C.matchOverseerrUserId).mockReturnValue(7);
    vi.mocked(C.overseerrCreateRequest).mockResolvedValue({ status: 2 } as never);
    const r = await submitRequest(movie, []);
    expect(r).toMatchObject({ ok: true, autoApproved: true });
    expect(C.bustCache).toHaveBeenCalledWith("overseerr:requests");
    // The feeds and this person's watchlist show the title's state, so they are read again.
    expect(C.bustCache).toHaveBeenCalledWith("overseerr:discover:trending");
    expect(C.bustCache).toHaveBeenCalledWith("overseerr:watchlist:7");
  });

  it("blocks when the user's movie limit is used up", async () => {
    vi.mocked(C.matchOverseerrUserId).mockReturnValue(7);
    vi.mocked(C.overseerrUserQuota).mockResolvedValue({ movie: { restricted: true, used: 3, limit: 3, days: 7 } } as never);
    expect(await submitRequest(movie, [])).toEqual({ ok: false, message: "You have no movies left this week. Try again later." });
    expect(C.overseerrCreateRequest).not.toHaveBeenCalled();
  });

  it("answers in plain words when creation throws", async () => {
    session.mockResolvedValue(admin);
    vi.mocked(C.overseerrCreateRequest).mockRejectedValue(new Error("[overseerr] HTTP 403 for http://overseerr:5055/api/v1/request"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await submitRequest(movie, [])).toEqual({ ok: false, message: "The request could not be sent. Please try again." });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("HTTP 403"));
    warn.mockRestore();
  });
});

describe("reviewRequest", () => {
  it("refuses a member without `approvals` write", async () => {
    expect(await reviewRequest("os-1", "approve")).toEqual({ ok: false, message: "You don't have permission to approve or decline requests." });
    expect(C.overseerrReview).not.toHaveBeenCalled();
  });

  it("approves and posts a note when given a media id", async () => {
    session.mockResolvedValue(admin);
    vi.mocked(C.overseerrComment).mockResolvedValue(undefined as never); // .catch() needs a promise
    const r = await reviewRequest("os-5", "approve", "looks good", 42);
    expect(r).toMatchObject({ ok: true });
    expect(C.overseerrReview).toHaveBeenCalledWith(5, "approve");
    expect(C.overseerrComment).toHaveBeenCalledWith(42, "looks good");
  });

  it("surfaces upstream failure", async () => {
    session.mockResolvedValue(admin);
    vi.mocked(C.overseerrReview).mockRejectedValue(new Error("nope"));
    expect(await reviewRequest("os-5", "decline")).toEqual({ ok: false, message: "nope" });
  });
});

describe("deleteRequest", () => {
  it("cancels a pending request the user owns (admin)", async () => {
    session.mockResolvedValue(admin);
    vi.mocked(C.overseerrRequestDetails).mockResolvedValue({ status: "pending" } as never);
    expect(await deleteRequest("os-9")).toEqual({ ok: true, message: "Request cancelled" });
    expect(C.overseerrDeleteRequest).toHaveBeenCalledWith(9);
  });

  it("refuses to cancel an available request", async () => {
    session.mockResolvedValue(admin);
    vi.mocked(C.overseerrRequestDetails).mockResolvedValue({ status: "available" } as never);
    expect(await deleteRequest("os-9")).toMatchObject({ ok: false });
    expect(C.overseerrDeleteRequest).not.toHaveBeenCalled();
  });

  it.each(["approved", "processing", "failed"])("lets no one without `library` write cancel a %s request", async (status) => {
    vi.mocked(C.overseerrRequestDetails).mockResolvedValue({ status, requesterEmail: "m@x" } as never);
    expect(await deleteRequest("os-9")).toEqual({ ok: false, message: "This request is already approved, so it can't be cancelled any more." });
    expect(C.overseerrDeleteRequest).not.toHaveBeenCalled();
  });

  it("lets a member cancel their own request while it waits, and `library` write after that", async () => {
    vi.mocked(C.overseerrRequestDetails).mockResolvedValue({ status: "pending", requesterEmail: "m@x" } as never);
    expect(await deleteRequest("os-9")).toMatchObject({ ok: true });
    session.mockResolvedValue(admin);
    vi.mocked(C.overseerrRequestDetails).mockResolvedValue({ status: "approved" } as never);
    expect(await deleteRequest("os-9")).toMatchObject({ ok: true });
  });

  it("forbids a member who doesn't own the request", async () => {
    vi.mocked(C.overseerrRequestDetails).mockResolvedValue({ status: "pending", requesterId: 99, requesterEmail: "other@x" } as never);
    expect(await deleteRequest("os-9")).toEqual({ ok: false, message: "forbidden" });
  });
});

describe("editRequest", () => {
  it("edits a pending request", async () => {
    session.mockResolvedValue(admin);
    vi.mocked(C.overseerrRequestDetails).mockResolvedValue({ id: 3, status: "pending", tmdbId: 1399, kind: "series", seasons: [1] } as never);
    expect(await editRequest("os-3", [1, 2], "7")).toEqual({ ok: true, message: "Request updated" });
    expect(C.overseerrEditRequest).toHaveBeenCalledWith(3, { mediaType: "tv", seasons: [1, 2], profileId: 7 });
  });

  it("only allows editing pending requests", async () => {
    session.mockResolvedValue(admin);
    vi.mocked(C.overseerrRequestDetails).mockResolvedValue({ status: "approved" } as never);
    expect(await editRequest("os-3", [], undefined)).toMatchObject({ ok: false });
  });
});

describe("getQualityProfiles", () => {
  it("falls back to the static list when Overseerr is off", async () => {
    session.mockResolvedValue(admin);
    secret.mockResolvedValue(null);
    expect((await getQualityProfiles("movie")).length).toBeGreaterThan(0);
  });

  it("returns live profiles when available", async () => {
    session.mockResolvedValue(admin);
    vi.mocked(C.overseerrMovieProfiles).mockResolvedValue([{ id: "1", label: "HD" }] as never);
    expect(await getQualityProfiles("movie")).toEqual([{ id: "1", label: "HD" }]);
  });
});

describe("what a non-admin learns from a request action", () => {
  const approver = { id: "m", email: "m@x", role: "user", groups: ["friends"], levels: ADMIN_LEVELS } as never;

  it.each([
    ["reviewRequest", () => reviewRequest("os-5", "decline"), C.overseerrReview],
    ["deleteRequest", () => deleteRequest("os-5"), C.overseerrRequestDetails],
    ["editRequest", () => editRequest("os-5", [1]), C.overseerrRequestDetails],
  ])("%s keeps upstream error text to itself", async (_name, act, upstream) => {
    secret.mockResolvedValue("s");
    session.mockResolvedValue(approver);
    vi.mocked(upstream).mockRejectedValue(new Error("Overseerr at overseerr.lan answered 500"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = await act();
    expect(result.ok).toBe(false);
    expect(result.message).not.toMatch(/overseerr|500/i);
    warn.mockRestore();
  });

  it("names Overseerr in the default profile only for someone who may see it", async () => {
    secret.mockResolvedValue("s");
    session.mockResolvedValue(approver);
    vi.mocked(getServiceConfigs).mockResolvedValue([{ id: "overseerr", cat: "request" }] as never);
    vi.mocked(C.overseerrMovieProfiles).mockResolvedValue([{ id: "default", label: "Default", sub: "Overseerr default" }] as never);
    vi.mocked(getServiceAccess).mockResolvedValueOnce(() => false);
    expect((await getQualityProfiles("movie"))[0].sub).toBe("Default");
    expect((await getQualityProfiles("movie"))[0].sub).toBe("Overseerr default");
  });
});
