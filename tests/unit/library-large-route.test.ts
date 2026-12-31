// The large files: the real route handler against a stubbed fetch.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(),
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `http://${id}.lan`, apiKey: "secret-key", insecureTls: false })),
  getServiceSecret: vi.fn(),
  getDeploymentSetting: vi.fn(async () => null),
}));

import { GET } from "@/app/api/library/large/route";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { ensureDb } from "@/lib/db/bootstrap";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import type { LargePage } from "@/lib/media/largeTypes";

const signIn = (role: "admin" | "user", levels: Partial<SectionLevels>) =>
  vi.mocked(getSessionUser).mockResolvedValue({ id: "u1", role, groups: [], levels: { ...NO_LEVELS, ...levels } } as never);

const GiB = 1024 ** 3;
const file = (gib: number, more: object = {}) => ({
  size: gib * GiB,
  quality: { quality: { name: "Remux-2160p" } },
  customFormatScore: 7300,
  mediaInfo: { resolution: "3840x2160", videoDynamicRangeType: "DV HDR10", audioCodec: "TrueHD Atmos", audioLanguages: "eng", runTime: "2:00:00" },
  ...more,
});
const movie = (id: number, title: string, gib: number) => ({
  id,
  tmdbId: id * 10,
  title,
  year: 2020,
  movieFile: file(gib),
  images: [{ coverType: "poster", url: `/MediaCover/${id}/poster.jpg` }],
});

const movies = [
  movie(1, "Small", 8),
  movie(2, "Large", 62),
  movie(3, "Larger", 71),
  movie(4, "Watched Now", 50),
  movie(5, "On The Way", 55),
  movie(6, "Broken One", 58),
  { id: 7, tmdbId: 70, title: "No File", sizeOnDisk: 0 },
];
const show = (id: number, title: string, episodes: number, gib: number) => ({
  id,
  tvdbId: id * 100,
  tmdbId: id * 1000,
  title,
  statistics: { episodeFileCount: episodes, sizeOnDisk: gib * GiB },
});
const shows = [show(21, "Big Show", 4, 80), show(22, "Lean Show", 10, 60), show(23, "Watched Show", 2, 40), show(24, "Reported Show", 2, 40), show(25, "Empty Show", 0, 0)];

let fail: (path: string, host: string) => boolean = () => false;
let issues: object[] = [];
let sessions: object[] = [];
let queue: object[] = [];

const fetchMock = vi.fn(async (input: string) => {
  const url = new URL(input);
  const host = url.host.split(".")[0];
  const p = url.pathname;
  if (fail(p, host)) return Response.json({ message: "down" }, { status: 500 });
  if (p === "/api/v3/movie") return Response.json(movies);
  if (p === "/api/v3/series") return Response.json(shows);
  if (p === "/api/v3/episodefile") {
    return Response.json([file(20, { seasonNumber: 2 }), file(20, { seasonNumber: 1 }), file(20, { seasonNumber: 1, quality: { quality: { name: "WEBDL-2160p" } } })]);
  }
  if (p === "/api/v3/queue") return Response.json({ totalRecords: queue.length, records: host === "radarr" ? queue : [] });
  if (p === "/api/v1/issue") return Response.json({ pageInfo: { results: issues.length }, results: issues });
  if (p === "/api/v2") return Response.json({ response: { data: { sessions } } });
  if (p === "/Sessions") return Response.json([{ Id: "j1", UserName: "a", DeviceName: "tv", NowPlayingItem: { Type: "Episode", Name: "Pilot", SeriesName: "Watched Show (2019)" } }]);
  if (p.includes("/history")) return Response.json({ records: [] });
  return new Response(null, { status: 404 });
});

const get = async (query: string) => {
  const res = await GET(new NextRequest(`http://app/api/library/large?${query}`));
  return { res, body: (await res.json()) as LargePage };
};

const SERVICES = ["radarr", "sonarr", "overseerr", "tautulli", "jellyfin"];

beforeAll(() => ensureDb());

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockClear();
  clearTtlCache();
  fail = () => false;
  sessions = [{ session_key: "1", media_type: "movie", title: "Watched Now", guids: ["tmdb://40"] }];
  queue = [{ id: 1, movieId: 5, title: "On.The.Way.2160p", size: 10, sizeleft: 5, status: "downloading", movie: { tmdbId: 50, title: "On The Way" } }];
  issues = [
    { id: 1, status: 1, media: { tmdbId: 60, mediaType: "movie" } },
    { id: 2, status: 1, media: { tmdbId: 24000, tvdbId: 2400, mediaType: "tv" } },
  ];
  vi.mocked(auth).mockResolvedValue({ user: { id: "u1" } } as never);
  vi.mocked(getServiceConfigs).mockResolvedValue(SERVICES.map((id) => ({ id, name: id, cat: "automation", host: `${id}.lan`, active: true })) as never);
  vi.mocked(getServiceSecret).mockResolvedValue("secret-key");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  signIn("admin", ADMIN_LEVELS);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("GET /api/library/large", () => {
  it("answers 401 without a session and 403 without `library` write, asking nobody", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await get("kind=movie")).res.status).toBe(401);
    vi.mocked(auth).mockResolvedValue({ user: { id: "u1" } } as never);
    signIn("user", { library: "read" });
    expect((await get("kind=movie")).res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["", "kind=music", "kind=movie&minGb=-1", "kind=movie&minGb=0.00", "kind=movie&page=0", "kind=movie&pageSize=51"])("refuses %j", async (query) => {
    expect((await get(query)).res.status).toBe(400);
  });

  it("lists movies over 40 GB, largest first, without the busy ones", async () => {
    const { res, body } = await get("kind=movie");
    expect(res.status).toBe(200);
    expect(body.items.map((i) => i.title)).toEqual(["Larger", "Large"]);
    expect(body).toMatchObject({ total: 2, minGb: 40, leftOut: { playing: 1, downloading: 1, reported: 1 }, unread: [], ok: true, configured: true });
    expect(body.items[1]).toMatchObject({
      kind: "movie",
      tmdbId: 20,
      sizeBytes: 62 * GiB,
      file: { quality: "Remux-2160p", score: 7300, facts: { resolution: "2160p", dolbyVision: true, objectSound: "lossless", readable: true } },
    });
    expect(body.items[1].poster).toContain("svc=radarr");
  });

  it("takes another limit and pages", async () => {
    const { body } = await get("kind=movie&minGb=7.5&page=2&pageSize=2");
    expect(body.total).toBe(3);
    expect(body.items.map((i) => i.title)).toEqual(["Small"]);
  });

  it("lists series by their size per episode, grouped by season", async () => {
    const { body } = await get("kind=series");
    expect(body.items.map((i) => i.title)).toEqual(["Big Show"]);
    expect(body.leftOut).toEqual({ playing: 1, downloading: 0, reported: 1 });
    const [item] = body.items;
    if (item.kind !== "series") throw new Error("not a series");
    expect(item).toMatchObject({ tvdbId: 2100, averageBytes: 20 * GiB, filesRead: true });
    expect(item.seasons.map((s) => [s.season, s.fileCount, s.facts.sizeBytes, s.quality])).toEqual([
      [1, 2, 40 * GiB, undefined],
      [2, 1, 20 * GiB, "Remux-2160p"],
    ]);
  });

  it("says so when a series' files can't be read", async () => {
    fail = (p) => p === "/api/v3/episodefile";
    const { body } = await get("kind=series");
    expect(body.items[0]).toMatchObject({ filesRead: false, seasons: [] });
  });

  it("says what couldn't be read instead of calling it empty", async () => {
    fail = (p, host) => p === "/api/v1/issue" || p === "/api/v2" || (p === "/api/v3/queue" && host === "radarr");
    const { body } = await get("kind=movie");
    expect(body.unread).toEqual(["playing", "downloading", "reported"]);
    expect(body.total).toBe(5);
    expect(body.leftOut).toEqual({ playing: 0, downloading: 0, reported: 0 });
  });

  const calls = (path: string) => fetchMock.mock.calls.filter((c) => new URL(c[0]).pathname === path).length;
  const reads = () => ["/api/v2", "/Sessions", "/api/v3/queue", "/api/v1/issue"].map(calls);

  it("keeps what the checks found as long as the title list", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const first = (await get("kind=movie")).body;
    const asked = reads();
    expect((await get("kind=movie")).body.leftOut).toEqual(first.leftOut);
    expect(reads()).toEqual(asked);
    vi.advanceTimersByTime(61_000);
    // Then they are asked again, and a failure shows at once instead of the old answer.
    fail = (p) => p === "/api/v1/issue";
    expect((await get("kind=movie")).body.unread).toEqual(["reported"]);
    vi.useRealTimers();
  });

  it("asks again after a failed check instead of keeping it as an empty answer", async () => {
    fail = (p) => p === "/api/v2" || p === "/api/v1/issue";
    const down = (await get("kind=movie")).body;
    expect(down.unread).toEqual(["playing", "reported"]);
    expect((await get("kind=movie")).body.unread).toEqual(["playing", "reported"]);
    fail = () => false;
    expect((await get("kind=movie")).body).toMatchObject({ unread: [], leftOut: { playing: 1, downloading: 1, reported: 1 } });
  });

  it("says when the library can't be read, or isn't set up", async () => {
    fail = (p) => p === "/api/v3/movie";
    expect((await get("kind=movie")).body).toMatchObject({ ok: false, items: [] });
    vi.mocked(getServiceSecret).mockResolvedValue(null as never);
    expect((await get("kind=movie")).body).toMatchObject({ configured: false, items: [] });
  });

  it("names no service in the covers for people who aren't admins", async () => {
    signIn("user", { library: "write" });
    const { res, body } = await get("kind=movie");
    expect(res.status).toBe(200);
    expect(JSON.stringify(body)).not.toMatch(/radarr/i);
  });
});
