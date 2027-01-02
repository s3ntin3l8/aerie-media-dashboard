// GET /api/requests/mine: in which quality a request is ready.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const arrGet = vi.fn();
const list = vi.fn();
vi.mock("@/auth", () => ({ auth: async () => ({ user: {} }) }));
vi.mock("@/lib/session", () => ({ getSessionUser: async () => ({ id: "f", role: "user", levels: { ...NO_LEVELS, requests: "read" } }) }));
vi.mock("@/lib/db/client", () => ({
  db: { select: () => ({ from: () => ({ where: async () => [] }) }) },
  schema: { requestDecisions: { requestId: "requestId", decision: "d", reason: "r", at: "a" } },
}));
vi.mock("@/lib/db/bootstrap", () => ({ ensureDb: vi.fn() }));
vi.mock("drizzle-orm", () => ({ inArray: vi.fn() }));
vi.mock("@/lib/integrations/clients/overseerr-requests", () => ({ overseerrRequestsOf: async () => [] }));
vi.mock("@/lib/auth/overseerrAccount", () => ({ resolveOverseerrUserId: async () => ({ id: 8, failed: false }) }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: async () => () => false }));
vi.mock("@/lib/integrations/clients", () => ({
  overseerrRequests: () => list(),
  overseerrFillDetails: async (r: unknown) => r,
  overseerrUserQuota: async () => null,
}));
vi.mock("@/lib/integrations/clients/arr", () => ({ arrGet: (...a: unknown[]) => arrGet(...a), arrPoster: vi.fn(), arrQualityProfileMap: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceSecret: async () => "key",
  getServiceConfigs: async () => [
    { id: "radarr", name: "Radarr", host: "radarr.lan", cat: "automation", active: true },
    { id: "sonarr", name: "Sonarr", host: "sonarr.lan", cat: "automation", active: true },
  ],
}));
vi.mock("@/lib/media/downloads", () => ({ getDownloads: async () => ({ items: [], sources: [{ id: "radarr", ok: true }, { id: "sonarr", ok: true }], importedToday: 0 }) }));

import { GET } from "@/app/api/requests/mine/route";
import { NO_LEVELS } from "@/lib/auth/sections";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { clearRequestFacts } from "@/lib/media/requestFacts";
import { FILE_READS, FILE_WAIT_MS } from "@/lib/media/requestQuality";
import { forgetRequestStates } from "@/lib/media/requestStatus";

const now = new Date().toISOString();
const request = (id: number, over: Record<string, unknown> = {}) => ({
  id: `os-${id}`, title: `T${id}`, kind: "movie", year: 2025, user: "8", status: "approved", requested: "", modified: now, tmdbId: id, ...over,
});
const show = (id: number, over: Record<string, unknown> = {}) => request(id, { kind: "series", ...over });

const file = (resolution: number, season?: number) => ({
  ...(season == null ? {} : { seasonNumber: season }),
  size: 123456789,
  quality: { quality: { name: `WEBDL-${resolution}p`, resolution } },
  sceneName: "Secret.Release.Name-GROUP",
  relativePath: "Secret.Release.Name.mkv",
  mediaInfo: { audioCodec: "EAC3 Atmos", audioChannels: 5.1, videoDynamicRange: "HDR", videoDynamicRangeType: "DV HDR10" },
});

/** Sonarr's series `id` is TMDB's `id - 100`; `seasons` is [number, here, all]. */
const series = (id: number, seasons: [number, number, number][]) => ({
  id,
  tmdbId: id - 100,
  seasons: seasons.map(([seasonNumber, episodeFileCount, totalEpisodeCount]) => ({ seasonNumber, statistics: { episodeFileCount, totalEpisodeCount } })),
});

let movies: object[] = [];
let shows: ReturnType<typeof series>[] = [];
let files: (id: number) => Promise<object[]> = async () => [];
const fileReads = () => arrGet.mock.calls.filter(([, path]) => String(path).includes("episodefile")).length;

const read = async () => {
  const res = await GET(new Request("http://aerie.example/api/requests/mine"));
  const body = await res.json();
  return { body, byId: new Map<string, { state: string; quality?: string }>(body.items.map((r: { id: string }) => [r.id, r])) };
};

beforeEach(() => {
  vi.clearAllMocks();
  clearTtlCache();
  clearRequestFacts();
  forgetRequestStates();
  movies = [];
  shows = [];
  files = async () => [];
  arrGet.mockImplementation(async (service: string, path: string) => {
    if (service === "radarr") return movies;
    if (path.startsWith("/api/v3/episodefile")) return files(Number(path.split("=")[1]));
    return shows;
  });
});
afterEach(() => vi.useRealTimers());

describe("quality of a ready request", () => {
  it("is the movie file's picture and sound, and nothing internal", async () => {
    movies = [{ tmdbId: 1, hasFile: true, movieFile: file(2160) }];
    list.mockResolvedValue([request(1)]);
    const { body, byId } = await read();
    expect(byId.get("os-1")).toMatchObject({ state: "ready", quality: "4K, Dolby Vision, Atmos" });
    expect(JSON.stringify(body)).not.toMatch(/Secret|GROUP|WEBDL|radarr|sonarr|123456789/i);
    expect(fileReads()).toBe(0);
  });

  it("is the sharpness of the requested seasons of a series", async () => {
    shows = [series(101, [[1, 2, 2], [2, 2, 2]]), series(102, [[1, 3, 3]]), series(103, [[1, 2, 4]]), series(104, [[1, 2, 2]])];
    files = async (id) => {
      if (id === 101) return [file(1080, 1), file(1080, 1), file(2160, 2), file(2160, 2), file(720, 0)];
      if (id === 102) return [file(2160, 1), file(2160, 1), file(1080, 1)];
      if (id === 103) return [file(2160, 1), file(1080, 1)];
      return [];
    };
    list.mockResolvedValue([show(1, { seasons: [2] }), show(2), show(3), show(4)]);
    const { body, byId } = await read();
    expect(byId.get("os-1")?.quality).toBe("4K");
    expect(byId.get("os-2")?.quality).toBe("Mostly 4K");
    expect(byId.get("os-3")).toMatchObject({ state: "partial", quality: "4K and 1080p" });
    expect(byId.get("os-4")).toMatchObject({ state: "ready" });
    expect(byId.get("os-4")?.quality).toBeUndefined();
    expect(JSON.stringify(body)).not.toMatch(/Secret|GROUP|WEBDL|radarr|sonarr|123456789/i);
    // Kept for five minutes.
    await read();
    expect(fileReads()).toBe(4);
  });

  it("is not said for a request that isn't here, and no files are read for it", async () => {
    movies = [{ tmdbId: 1, hasFile: true, movieFile: file(2160) }];
    shows = [series(102, [[1, 0, 8]])];
    list.mockResolvedValue([request(1, { status: "pending" }), show(2)]);
    const { byId } = await read();
    expect(byId.get("os-1")).toMatchObject({ state: "waiting" });
    expect(byId.get("os-1")?.quality).toBeUndefined();
    expect(byId.get("os-2")?.quality).toBeUndefined();
    expect(fileReads()).toBe(0);
  });

  it("goes when the request is no longer ready, even if the last standing is kept", async () => {
    movies = [{ tmdbId: 1, hasFile: true, movieFile: file(2160) }];
    list.mockResolvedValue([request(1)]);
    expect((await read()).byId.get("os-1")?.quality).toBeDefined();
    // Radarr can't be read: the standing stays "ready", what the file was is not known.
    clearRequestFacts();
    arrGet.mockRejectedValue(new Error("down"));
    const { byId } = await read();
    expect(byId.get("os-1")).toMatchObject({ state: "ready" });
    expect(byId.get("os-1")?.quality).toBeUndefined();
  });

  it("does not hold up the list for a slow Sonarr, and shows with a later read", async () => {
    vi.useFakeTimers();
    const ids = Array.from({ length: FILE_READS + 2 }, (_, i) => i + 1);
    shows = ids.map((i) => series(100 + i, [[1, 1, 1]]));
    const answers: (() => void)[] = [];
    files = () => new Promise((done) => answers.push(() => done([file(2160, 1)])));
    list.mockResolvedValue(ids.map((i) => show(i)));
    let result: Awaited<ReturnType<typeof read>> | undefined;
    void read().then((r) => (result = r));
    await vi.advanceTimersByTimeAsync(FILE_WAIT_MS - 1);
    expect(result).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(result!.body.items).toHaveLength(ids.length);
    expect(result!.body.items.some((r: { quality?: string }) => r.quality)).toBe(false);
    expect(fileReads()).toBe(FILE_READS);
    // The late answers are kept.
    answers.forEach((answer) => answer());
    await vi.advanceTimersByTimeAsync(0);
    files = async () => [file(2160, 1)];
    const later = await read();
    expect(later.body.items.every((r: { quality?: string }) => r.quality === "4K")).toBe(true);
    expect(fileReads()).toBe(ids.length);
  });

  it("does without a series whose files can't be read", async () => {
    shows = [series(101, [[1, 1, 1]])];
    files = async () => {
      throw new Error("down");
    };
    list.mockResolvedValue([show(1)]);
    const { byId } = await read();
    expect(byId.get("os-1")).toMatchObject({ state: "ready" });
    expect(byId.get("os-1")?.quality).toBeUndefined();
  });
});
