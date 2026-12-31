import { describe, it, expect, vi, beforeEach } from "vitest";

const rows = vi.fn();
const account = vi.fn();
const quota = vi.fn();
const list = vi.fn();
const secret = vi.fn();
const sees = vi.fn();
const arrGet = vi.fn();
const older = vi.fn();
vi.mock("@/lib/integrations/clients/overseerr-requests", () => ({ overseerrRequestsOf: (id: number) => older(id) }));
vi.mock("@/lib/db/client", () => ({
  db: { select: () => ({ from: () => ({ where: () => rows() }) }) },
  schema: { requestDecisions: { requestId: "requestId", decision: "d", reason: "r", at: "a" } },
}));
vi.mock("@/lib/db/bootstrap", () => ({ ensureDb: vi.fn() }));
vi.mock("drizzle-orm", () => ({ inArray: vi.fn() }));
vi.mock("@/lib/auth/overseerrAccount", () => ({ resolveOverseerrUserId: () => account() }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: async () => sees }));
vi.mock("@/lib/integrations/clients", () => ({
  overseerrRequests: () => list(),
  overseerrFillDetails: async (r: unknown) => r,
  overseerrUserQuota: () => quota(),
}));
vi.mock("@/lib/integrations/clients/arr", () => ({ arrGet: (...a: unknown[]) => arrGet(...a) }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceSecret: (id: string) => secret(id),
  getServiceConfigs: async () => [
    { id: "radarr", name: "Radarr", host: "radarr.lan", cat: "automation", active: true },
    { id: "sonarr", name: "Sonarr", host: "sonarr.lan", cat: "automation", active: true },
    { id: "plex", name: "Plex", host: "plex.lan", cat: "media", active: true },
  ],
}));
vi.mock("@/lib/media/downloads", () => ({ getDownloads: async () => ({ items: [], sources: [{ id: "radarr", ok: true }], importedToday: 0 }) }));

import { getMyRequests } from "@/lib/media/myRequests";
import { clearRequestFacts, movieFacts, seriesFacts } from "@/lib/media/requestFacts";
import { forgetRequestStates } from "@/lib/media/requestStatus";
import { NO_LEVELS } from "@/lib/auth/sections";
import type { AppUser } from "@/lib/types";

const friend = { id: "f", email: "f@x", role: "user", levels: NO_LEVELS } as AppUser;
const admin = { ...friend, role: "admin" } as AppUser;
const now = new Date().toISOString();
const request = (id: number, user: string, over: Record<string, unknown> = {}) => ({
  id: `os-${id}`, title: `T${id}`, kind: "movie", year: 2025, user, status: "available", requested: "", modified: now, tmdbId: id,
  plexUrl: "https://app.plex.tv/x", requesterEmail: "who@x", art: "/api/artwork?svc=overseerr&ref=%2Fp.jpg", ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  clearRequestFacts();
  forgetRequestStates();
  secret.mockResolvedValue("key");
  account.mockResolvedValue({ id: 8, failed: false });
  list.mockResolvedValue([request(1, "8"), request(2, "3"), request(3, "8", { status: "declined" })]);
  rows.mockResolvedValue([{ requestId: 3, decision: "declined", reason: "Not now", at: new Date() }]);
  quota.mockResolvedValue({ movie: { limit: 5, used: 2, days: 7 }, tv: { limit: 0, used: 0 } });
  sees.mockReturnValue(true);
  arrGet.mockResolvedValue([]);
});

describe("getMyRequests", () => {
  it("returns only the signed-in person's requests, for admins too", async () => {
    for (const user of [friend, admin]) {
      const result = await getMyRequests(user);
      expect(result.items.map((r) => r.id)).toEqual(["os-1", "os-3"]);
      expect(result.items[1].reason).toBe("Not now");
      expect(result.left).toEqual({ movies: 3, days: 7 });
      expect(JSON.stringify(result)).not.toContain("who@x");
    }
  });

  it("leaves a hidden media server out for a friend", async () => {
    sees.mockImplementation((s: { id: string }) => s.id !== "plex");
    const result = await getMyRequests(friend);
    expect(result.items[0].plexUrl).toBeUndefined();
    expect(result.items[0].art).toContain("svc=s4");
    expect((await getMyRequests(admin)).items[0].plexUrl).toBeDefined();
  });

  it("is empty without Overseerr, and says when nothing can be read", async () => {
    secret.mockResolvedValueOnce(null);
    expect(await getMyRequests(friend)).toEqual({ items: [], ok: true, linked: true });
    account.mockResolvedValueOnce({ id: 8, failed: true });
    expect(await getMyRequests(friend)).toMatchObject({ items: [], ok: false });
    account.mockResolvedValueOnce({ failed: false });
    expect(await getMyRequests(friend)).toMatchObject({ items: [], linked: false });
    list.mockRejectedValueOnce(new Error("down"));
    expect(await getMyRequests(friend)).toMatchObject({ items: [], ok: false });
  });

  it("does without decisions, limits and Radarr when those can't be read", async () => {
    rows.mockRejectedValue(new Error("db"));
    quota.mockRejectedValue(new Error("x"));
    arrGet.mockRejectedValue(new Error("down"));
    const result = await getMyRequests(friend);
    expect(result.items).toHaveLength(2);
    expect(result.left).toBeUndefined();
  });
});

describe("request facts", () => {
  it("shapes Radarr's and Sonarr's answers, leaving specials out", async () => {
    arrGet.mockImplementation(async (service: string) =>
      service === "radarr"
        ? [{ tmdbId: 4, hasFile: true, movieFile: { dateAdded: now } }, { title: "no id" }]
        : [{ id: 5, tmdbId: 6, seasons: [{ seasonNumber: 0 }, { seasonNumber: 1, statistics: { episodeFileCount: 2, totalEpisodeCount: 8 } }, { seasonNumber: 2 }] }, { id: 7 }]);
    expect([...(await movieFacts())!]).toEqual([[4, expect.objectContaining({ hasFile: true, fileAdded: now })]]);
    expect(await seriesFacts()).toEqual([
      { id: 5, tmdbId: 6, seasons: [expect.objectContaining({ season: 1, have: 2, total: 8 }), expect.objectContaining({ season: 2, have: 0, total: 0 })] },
      { id: 7, tmdbId: undefined, seasons: [] },
    ]);
  });

  it("keeps the last good answer through an outage, else knows nothing", async () => {
    vi.useFakeTimers();
    arrGet.mockRejectedValueOnce(new Error("down"));
    expect(await movieFacts()).toBeNull();
    arrGet.mockResolvedValueOnce([{ tmdbId: 4 }]);
    expect((await movieFacts())?.size).toBe(1);
    expect((await movieFacts())?.size).toBe(1);
    expect(arrGet).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(60_000);
    arrGet.mockRejectedValueOnce(new Error("down"));
    expect((await movieFacts())?.size).toBe(1);
    vi.useRealTimers();
  });

  it("does not ask an unconfigured service", async () => {
    secret.mockResolvedValue(null);
    expect(await movieFacts()).toBeNull();
    expect(await seriesFacts()).toBeNull();
    expect(arrGet).not.toHaveBeenCalled();
  });
});

describe("more requests than the list reaches", () => {
  it("still shows one's own older ones that aren't settled", async () => {
    list.mockResolvedValue(Array.from({ length: 250 }, (_, i) => request(i + 1000, i === 0 ? "8" : "3")));
    older.mockResolvedValue([request(1000, "8"), request(5, "8", { status: "pending" })]);
    const result = await getMyRequests(admin);
    expect(result.items.map((r) => r.id).sort()).toEqual(["os-1000", "os-5"]);
    expect(older).toHaveBeenCalledWith(8);
  });
});
