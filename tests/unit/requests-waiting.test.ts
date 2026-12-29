// The inbox's extras: the expected 4K size, the free space, and that none of them can hold up
// or fail the list.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mockEnv } from "./clientsMocks";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";

vi.mock("@/lib/env", () => mockEnv());
vi.mock("@/lib/integrations/registry", () => ({
  getServiceSecret: vi.fn(async () => "key"),
  getServiceConfigs: vi.fn(async () => [{ id: "radarr", active: true }, { id: "sonarr", active: true }]),
}));
vi.mock("@/lib/integrations/clients", () => ({ overseerrRequests: vi.fn(), overseerrFillDetails: vi.fn(async (l) => l), overseerrUserQuota: vi.fn() }));
vi.mock("@/lib/integrations/clients/arr", () => ({ arrGet: vi.fn(), arrMovieIndexes: vi.fn(), arrQualityProfileMap: vi.fn() }));
vi.mock("@/lib/integrations/clients/overseerr-title", () => ({ overseerrTitle: vi.fn() }));

import * as C from "@/lib/integrations/clients";
import { arrGet, arrMovieIndexes, arrQualityProfileMap } from "@/lib/integrations/clients/arr";
import { overseerrTitle } from "@/lib/integrations/clients/overseerr-title";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { getServiceSecret } from "@/lib/integrations/registry";
import { expectedSize, freeSpace, MIN_COMPARABLE } from "@/lib/requests/sizes";
import { EXTRA_WAIT_MS, getWaiting } from "@/lib/requests/waiting";
import { aboutSize, askedAgo, freeText, inboxHeadline, quotaText, youAsked } from "@/lib/requests/waitingTypes";

const GB = 1024 ** 3;
const admin = { role: "admin", levels: ADMIN_LEVELS } as never;
const files = (...sizes: [string, number][]) => ({ fileIndex: new Map(sizes.map(([label, sizeBytes], i) => [i, { label, sizeBytes }])) }) as never;
const show = (qualityProfileId: number, count: number, size: number) => ({ qualityProfileId, seasons: [{ statistics: { episodeFileCount: count, sizeOnDisk: size } }] });
const pending = (over: object = {}) => ({ id: "os-1", title: "Film", kind: "movie", year: 2025, user: "7", status: "pending", requesterName: "Sam", art: "/api/artwork?svc=overseerr&ref=%2Fa.jpg", ...over });

beforeEach(() => {
  vi.clearAllMocks();
  clearTtlCache();
  vi.mocked(getServiceSecret).mockResolvedValue("key");
  vi.mocked(arrMovieIndexes).mockResolvedValue(files(["2160p Blu-ray", 20 * GB], ["2160p WEB-DL", 22 * GB], ["2160p", 24 * GB], ["1080p", 8 * GB]));
  vi.mocked(arrQualityProfileMap).mockResolvedValue({ 1: "HD-1080p", 2: "Ultra-HD" });
  vi.mocked(arrGet).mockImplementation((async (_id: string, path: string) =>
    path.endsWith("rootfolder")
      ? [{ freeSpace: 100 * GB }, { freeSpace: 500 * GB }, { freeSpace: 900 * GB, accessible: false }]
      : [show(2, 10, 60 * GB), show(2, 5, 30 * GB), show(2, 1, 6 * GB), show(1, 10, 10 * GB), show(2, 0, 0)]) as never);
  vi.mocked(overseerrTitle).mockResolvedValue({ seasons: [{ seasonNumber: 1, episodeCount: 8 }, { seasonNumber: 2, episodeCount: 10 }, { seasonNumber: 3 }] } as never);
  vi.mocked(C.overseerrUserQuota).mockResolvedValue({ movie: { limit: null, used: 1 }, tv: { limit: 10, used: 3, days: 7 } } as never);
});
afterEach(() => vi.useRealTimers());

describe("expected size in 4K", () => {
  it("is the average of the library's 4K movies", async () => {
    expect(await expectedSize({ kind: "movie" })).toBe(22 * GB);
  });

  it("is, for a series, the average 4K episode times the episodes asked for", async () => {
    expect(await expectedSize({ kind: "series", tmdbId: 5, seasons: [1, 2] })).toBe(18 * 6 * GB);
  });

  it(`is left out with fewer than ${MIN_COMPARABLE} comparable titles, or an unknown episode count`, async () => {
    vi.mocked(arrMovieIndexes).mockResolvedValue(files(["2160p", GB], ["2160p", GB]));
    expect(await expectedSize({ kind: "movie" })).toBeUndefined();
    expect(await expectedSize({ kind: "series", tmdbId: 5, seasons: [3] })).toBeUndefined();
    expect(await expectedSize({ kind: "series", tmdbId: 5 })).toBeUndefined();
    clearTtlCache();
    vi.mocked(arrGet).mockResolvedValue([show(2, 1, GB)] as never);
    expect(await expectedSize({ kind: "series", tmdbId: 5, seasons: [1] })).toBeUndefined();
  });

  it("is left out without Radarr or Sonarr", async () => {
    vi.mocked(getServiceSecret).mockResolvedValue(null);
    expect(await expectedSize({ kind: "movie" })).toBeUndefined();
    expect(await expectedSize({ kind: "series", tmdbId: 5, seasons: [1] })).toBeUndefined();
    expect(await freeSpace("movie")).toBeUndefined();
  });
});

describe("free space", () => {
  it("is the roomiest reachable root folder, and never 0", async () => {
    expect(await freeSpace("movie")).toBe(500 * GB);
    vi.mocked(arrGet).mockResolvedValue([{ freeSpace: 0 }] as never);
    expect(await freeSpace("series")).toBeUndefined();
  });
});

describe("getWaiting", () => {
  it("lists only what waits, with its extras", async () => {
    vi.mocked(C.overseerrRequests).mockResolvedValue([pending(), pending({ id: "os-2", status: "approved" }), pending({ id: "os-3", kind: "series", tmdbId: 5, seasons: [1] })] as never);
    const { items, ok } = await getWaiting(admin);
    expect(ok).toBe(true);
    expect(items.map((r) => r.id)).toEqual(["os-1", "os-3"]);
    expect(items[0]).toMatchObject({ sizeBytes: 22 * GB, freeBytes: 500 * GB, quota: undefined });
    expect(items[1]).toMatchObject({ sizeBytes: 48 * GB, quota: { used: 3, limit: 10, days: 7 } });
  });

  it("keeps service names out of a member's artwork links", async () => {
    vi.mocked(C.overseerrRequests).mockResolvedValue([pending()] as never);
    const { items } = await getWaiting({ role: "user", levels: NO_LEVELS } as never);
    expect(items[0].art).not.toContain("overseerr");
  });

  it("still lists when the extras fail or hang", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(C.overseerrRequests).mockResolvedValue([pending({ requesterName: undefined })] as never);
    vi.mocked(C.overseerrFillDetails).mockRejectedValueOnce(new Error("slow"));
    vi.mocked(arrMovieIndexes).mockReturnValue(new Promise(() => {}));
    vi.mocked(arrGet).mockRejectedValue(new Error("down"));
    vi.mocked(C.overseerrUserQuota).mockRejectedValue(new Error("down"));
    const list = getWaiting(admin);
    await vi.advanceTimersByTimeAsync(EXTRA_WAIT_MS);
    const [item] = (await list).items;
    expect(item).toMatchObject({ title: "Film", requesterName: "Someone" });
    expect([item.sizeBytes, item.freeBytes, item.quota]).toEqual([undefined, undefined, undefined]);
    warn.mockRestore();
  });

  it("says when the requests can't be read, and is empty without Overseerr", async () => {
    vi.mocked(C.overseerrRequests).mockRejectedValue(new Error("x"));
    expect(await getWaiting(admin)).toEqual({ items: [], ok: false });
    vi.mocked(getServiceSecret).mockResolvedValue(null);
    const off = await getWaiting(admin);
    expect(off).toEqual({ items: [], ok: true, off: true });
    expect(inboxHeadline(off)).toBe("Requests aren’t set up.");
  });
});

describe("the inbox's texts", () => {
  it("words sizes, times, limits and the headline", () => {
    expect(aboutSize(23.6 * 1e9)).toBe("About 22 GB");
    expect(aboutSize(1.5 * 1024 * GB)).toBe("About 1.5 TB");
    expect(freeText(1.6 * 1024 * GB)).toBe("1.6 TB is free.");
    expect(freeText(20 * GB)).toBe("20 GB is free.");
    expect(quotaText("series", { used: 3, limit: 10, days: 7 })).toBe("3 of 10 seasons used this week");
    expect(quotaText("movie", { used: 0, limit: 1, days: 0 })).toBe("0 of 1 movie used");
    const now = Date.parse("2026-01-10T12:00:00Z");
    const ago = (iso: string) => askedAgo(iso, now);
    expect(ago("2026-01-10T12:00:00Z")).toBe("just now");
    expect(ago("2026-01-10T11:59:00Z")).toBe("1 minute ago");
    expect(ago("2026-01-10T09:00:00Z")).toBe("3 hours ago");
    expect(ago("2026-01-09T10:00:00Z")).toBe("Yesterday");
    expect(ago("2026-01-06T10:00:00Z")).toBe("4 days ago");
    expect(askedAgo(undefined)).toBeNull();
    expect(inboxHeadline(null)).toBe("Waiting");
    expect(inboxHeadline({ ok: false, items: [] })).toBe("The requests can’t be read right now.");
    expect(inboxHeadline({ ok: true, items: [] })).toBe("Nobody is waiting.");
    expect(inboxHeadline({ ok: true, items: [{} as never] })).toBe("One request is waiting.");
    expect(inboxHeadline({ ok: true, items: [{} as never, {} as never] })).toBe("Friends are waiting.");
  });
});

describe("youAsked", () => {
  it("says how long ago on the same day, and the date after that", () => {
    const now = new Date(2026, 9, 15, 10, 0).getTime();
    const at = (day: number, hour: number) => ({ asked: `${day} Oct`, askedAt: new Date(2026, 9, day, hour).toISOString() });
    expect(youAsked(at(15, 7), now)).toBe("You asked 3 hours ago.");
    expect(youAsked(at(15, 10), now)).toBe("You asked just now.");
    // Less than a day ago, but not today.
    expect(youAsked(at(14, 23), now)).toBe("You asked on 14 Oct.");
    expect(youAsked({ asked: "14 Oct" }, now)).toBe("You asked on 14 Oct.");
    expect(youAsked({ asked: "" }, now)).toBeNull();
  });
});
