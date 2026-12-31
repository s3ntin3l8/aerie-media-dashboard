// `?check=1` of the release search: the real route against a stubbed Radarr and Sonarr.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn() }));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(),
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `http://${id}.lan`, apiKey: "secret-key", insecureTls: false })),
  getServiceSecret: vi.fn(),
  getDeploymentSetting: vi.fn(async () => null),
}));

import { GET } from "@/app/api/media/releases/route";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { ADMIN_LEVELS } from "@/lib/auth/sections";
import { ensureDb } from "@/lib/db/bootstrap";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import type { CheckedSearch } from "@/lib/media/checkedReleaseTypes";

const GiB = 1024 ** 3;
const media = (gib: number, info: object = {}) => ({
  size: gib * GiB,
  mediaInfo: { resolution: "3840x2160", videoDynamicRangeType: "DV HDR10", audioCodec: "TrueHD Atmos", audioLanguages: "eng", runTime: "1:40:00", ...info },
});
const release = (n: number, title: string, gib: number, extra: object = {}) => ({
  guid: `guid-${n}`,
  indexerId: n + 1,
  title,
  protocol: "usenet",
  size: gib * GiB,
  quality: { quality: { name: "WEBDL-2160p" } },
  languages: [{ name: "English" }],
  customFormatScore: 100 - n,
  ...extra,
});

let found: unknown[] = [];
let movieFile: object | undefined;
let settings: object = {};
let seasonFiles: object[] = [];
let failFiles = false;

function answer(url: string): unknown {
  const u = new URL(url);
  const path = u.pathname;
  if (path === "/api/v3/movie" && u.searchParams.has("tmdbId")) {
    if (failFiles) return { error: true };
    return [{ id: 1, tmdbId: 10, title: "Far Quay", year: 2023, images: [{ coverType: "poster", url: "/MediaCover/1/poster.jpg" }], monitored: true, movieFile: movieFile && { id: 5, customFormatScore: 7300, relativePath: "a.mkv", ...movieFile } }];
  }
  if (path === "/api/v3/config/mediamanagement") return settings;
  if (path === "/api/v3/release") return found;
  if (path === "/api/v3/series") return [{ id: 2, tvdbId: 20, title: "Harbour", year: 2024, seasons: [{ seasonNumber: 1, monitored: true }] }];
  if (path === "/api/v3/episode") return [1, 2].map((n) => ({ id: n, seasonNumber: 1, episodeNumber: n, episodeFileId: 100 + n }));
  if (path === "/api/v3/episodefile") return seasonFiles;
  return undefined;
}

const get = async (query: string) => {
  const res = await GET(new NextRequest(`http://aerie.test/api/media/releases?${query}`));
  return { status: res.status, body: (await res.json()) as CheckedSearch & { message?: string } };
};

beforeAll(ensureDb);
beforeEach(() => {
  found = [];
  movieFile = media(62);
  settings = { recycleBin: "/data/recycle", recycleBinCleanupDays: 7 };
  seasonFiles = [101, 102].map((id) => ({ id, ...media(30) }));
  failFiles = false;
  vi.mocked(auth).mockResolvedValue({ user: {} } as never);
  vi.mocked(getSessionUser).mockResolvedValue({ id: "u1", role: "admin", groups: [], levels: ADMIN_LEVELS } as never);
  vi.mocked(getServiceAccess).mockResolvedValue(() => true);
  vi.mocked(getServiceConfigs).mockResolvedValue(["radarr", "sonarr"].map((id) => ({ id, active: true })) as never);
  vi.mocked(getServiceSecret).mockResolvedValue("secret-key");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const data = answer(String(input));
      const bad = data === undefined || (data as { error?: boolean }).error;
      return new Response(JSON.stringify(data ?? {}), { status: bad ? 500 : 200, headers: { "content-type": "application/json" } });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("GET /api/media/releases?check=1", () => {
  it("judges each release against the file as it is now", async () => {
    found = [
      release(0, "Far.Quay.2023.2160p.WEB-DL.DV.HDR.DDP5.1.Atmos-A", 24),
      release(1, "Far.Quay.2023.2160p.WEB-DL.DV.HDR.DDP5.1-B", 16),
    ];
    const { status, body } = await get("kind=movie&id=10&check=1");
    expect(status).toBe(200);
    expect(body.about).toMatchObject({ title: "Far Quay", year: 2023, sizeBytes: 62 * GiB, score: 7300, recycleBin: true, binDays: 7 });
    expect(body.checks?.[0]).toMatchObject({ index: 0, allowed: true, savedBytes: 38 * GiB });
    expect(body.checks?.[0].text).toContain("Dolby Vision");
    expect(body.checks?.[1]).toMatchObject({ allowed: false, reasons: ["Would lose Atmos"] });
    // The bin's path stays on the server.
    expect(JSON.stringify(body)).not.toContain("/data/recycle");
    if (body.status === "done") {
      const again = await get(`searchId=${body.searchId}&check=1`);
      expect(again.body.checks).toHaveLength(2);
    }
  });

  it("says a lost language as a warning and as data, and allows the release", async () => {
    movieFile = media(62, { audioLanguages: "eng/ger" });
    found = [release(0, "Far.Quay.2023.2160p.WEB-DL.DV.HDR.DDP5.1.Atmos-A", 24)];
    const { body } = await get("kind=movie&id=10&check=1");
    expect(body.checks?.[0]).toMatchObject({ allowed: true, warnings: ["Would lose German"], languages: { lost: ["German"] } });
  });

  it("says what a release adds that the file lacks", async () => {
    movieFile = media(62, { videoDynamicRangeType: "HDR10", audioCodec: "DTS-HD MA" });
    found = [release(0, "Far.Quay.2023.2160p.WEB-DL.DV.HDR.DDP5.1.Atmos-A", 24)];
    const { body } = await get("kind=movie&id=10&check=1");
    expect(body.checks?.[0].gains).toEqual(["Dolby Vision", "Atmos"]);
  });

  it("leaves the picker's answer as it was without check=1", async () => {
    found = [release(0, "Far.Quay.2023.2160p.WEB-DL-A", 24)];
    const { body } = await get("kind=movie&id=10");
    expect(body).not.toHaveProperty("about");
    expect(body).not.toHaveProperty("checks");
  });

  it("allows nothing when the file's details can't be read, and says why", async () => {
    movieFile = { size: 62 * GiB };
    settings = { recycleBin: "" };
    found = [release(0, "Far.Quay.2023.2160p.WEB-DL.DV.HDR.DDP5.1.Atmos-A", 24)];
    const { body } = await get("kind=movie&id=10&check=1");
    expect(body.about).toMatchObject({ recycleBin: false });
    expect(body.about).not.toHaveProperty("binDays");
    expect(body.checks?.[0].reasons).toEqual(["The details of the current file can't be read"]);
  });

  it("fails when there is no file, or the files can't be read", async () => {
    movieFile = undefined;
    expect((await get("kind=movie&id=10&check=1")).body).toMatchObject({ status: "failed", message: "There is no file here to replace." });
    failFiles = true;
    const res = await get("kind=movie&id=10&check=1");
    expect(res.body.status).toBe("failed");
  });

  it("says why when the files can't be read once the search is done", async () => {
    found = [release(0, "Harbour.S01.2160p.WEB-DL-A", 20, { fullSeason: true })];
    seasonFiles = { error: true } as never;
    const { body } = await get("kind=series&id=20&season=1&check=1");
    expect(body).toMatchObject({ status: "failed" });
    expect(body.message).toContain("The current file couldn’t be read.");
  });

  it("says that the recycle bin can't be read", async () => {
    settings = { error: true };
    found = [release(0, "Far.Quay.2023.2160p.WEB-DL-A", 24)];
    expect((await get("kind=movie&id=10&check=1")).body.about?.recycleBin).toBeNull();
  });

  it.each([
    ["kind=movie&id=10", "tmdbId=10"],
    ["kind=series&id=20&season=1", "tvdbId=20"],
  ])("reads the title's record only once (%s)", async (query, byId) => {
    const { checkedSearch } = await import("@/lib/media/checkedReleases");
    const { parseTarget } = await import("@/lib/media/monitoring");
    const q = new URLSearchParams(query);
    const target = parseTarget(
      q.get("kind") === "movie" ? { kind: "movie", tmdbId: 10 } : { kind: "series", tvdbId: 20, season: 1 },
    )!;
    const before = vi.mocked(fetch).mock.calls.length;
    const done = { status: "done", searchId: "s", releases: [] } as never;
    const checked = (await checkedSearch({ id: "u1", role: "admin" } as never, done, target, "s")) as { about: { year?: number } };
    expect(checked.about.year).toBeDefined();
    const urls = vi.mocked(fetch).mock.calls.slice(before).map((c) => String(c[0]));
    expect(urls.filter((u) => u.includes(byId) || /\/api\/v3\/(movie|series)\/\d+$/.test(u))).toHaveLength(1);
  });

  it("reads nothing again for a poll that is still waiting", async () => {
    const { checkedSearch } = await import("@/lib/media/checkedReleases");
    const before = vi.mocked(fetch).mock.calls.length;
    const waiting = { status: "searching", searchId: "s" } as const;
    expect(await checkedSearch({ id: "u1" } as never, waiting, null, "s")).toBe(waiting);
    expect(vi.mocked(fetch).mock.calls.length).toBe(before);
  });

  it("refuses a release that lacks an episode of the season", async () => {
    found = [
      release(0, "Harbour.S01.2160p.WEB-DL.DV.HDR.DDP5.1.Atmos-A", 40, { fullSeason: true }),
      release(1, "Harbour.S01E01.2160p.WEB-DL.DV.HDR.DDP5.1.Atmos-B", 10, { fullSeason: false, mappedEpisodeNumbers: [1] }),
    ];
    const { body } = await get("kind=series&id=20&season=1&check=1");
    expect(body.about).toMatchObject({ title: "Harbour", sizeBytes: 60 * GiB });
    expect(body.checks?.[0].allowed).toBe(true);
    expect(body.checks?.[1].reasons[0]).toBe("Doesn’t hold every episode that would be replaced");
  });
});
