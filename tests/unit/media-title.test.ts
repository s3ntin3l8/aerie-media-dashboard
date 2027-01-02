// One title: the reads (lib/media/title.ts), what each person gets of them
// (lib/media/titleViewer.ts) and the route, with only the upstreams faked.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { levelsFor } from "../levels";

const up = vi.hoisted(() => ({ arr: vi.fn(), overseerr: vi.fn() }));

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/auth/sectionLevels", () => ({ getSectionLevels: vi.fn(async () => levelsFor("user")) }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn() }));
vi.mock("@/lib/auth/overseerrAccount", () => ({ resolveOverseerrUserId: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({ getServiceConfigs: vi.fn(), getServiceSecret: vi.fn() }));
vi.mock("@/lib/media/downloads", () => ({ getDownloads: vi.fn() }));
vi.mock("@/lib/integrations/serviceClient", () => ({
  serviceClient: vi.fn(async () => ({ baseUrl: "http://seerr", apiKey: "k", json: up.overseerr })),
}));
vi.mock("@/lib/integrations/clients/arr", async (actual) => ({
  ...(await actual<typeof import("@/lib/integrations/clients/arr")>()),
  arrGet: up.arr,
  arrQualityProfileMap: vi.fn(async () => ({ 2: "Ultra-HD" })),
}));

import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { resolveOverseerrUserId } from "@/lib/auth/overseerrAccount";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { getDownloads } from "@/lib/media/downloads";
import { arrQualityProfileMap } from "@/lib/integrations/clients/arr";
import { IntegrationError } from "@/lib/integrations/http";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { bustTitle, getMovieTitle, getSeriesTitle, titleCacheKeys } from "@/lib/media/title";
import { titleForViewer } from "@/lib/media/titleViewer";
import { GET } from "@/app/api/media/[kind]/[id]/route";
import type { DownloadItem } from "@/lib/media/downloadTypes";
import type { AppUser } from "@/lib/types";

const movie = {
  id: 7,
  tmdbId: 100,
  title: "Film",
  titleSlug: "film-100",
  year: 2025,
  runtime: 118,
  overview: "About.",
  genres: ["Drama"],
  studio: "Studio",
  images: [
    { coverType: "poster", url: "/radarr/MediaCover/7/poster.jpg" },
    { coverType: "fanart", url: "/radarr/MediaCover/7/fanart.jpg" },
  ],
  digitalRelease: "2025-10-02",
  monitored: true,
  hasFile: true,
  qualityProfileId: 2,
  path: "/data/movies/Film",
  sizeOnDisk: 500,
  movieFile: {
    quality: { quality: { name: "WEBDL-2160p", resolution: 2160 } },
    sceneName: "Film.2025.2160p",
    mediaInfo: { audioCodec: "TrueHD Atmos", audioChannels: 7.1, audioLanguages: "eng/ger/und/eng", subtitles: "English / fre", videoDynamicRange: "HDR", videoDynamicRangeType: "DV HDR10" },
  },
};

const season = (seasonNumber: number, have: number, aired: number, total: number, monitored = true) => ({
  seasonNumber,
  monitored,
  statistics: { episodeFileCount: have, episodeCount: aired, totalEpisodeCount: total, sizeOnDisk: have * 10 },
});
const series = {
  id: 9,
  tvdbId: 200,
  tmdbId: 300,
  title: "Show",
  titleSlug: "show",
  network: "Net",
  monitored: true,
  path: "/data/tv/Show",
  statistics: { sizeOnDisk: 40 },
  seasons: [season(2, 2, 4, 8), season(0, 0, 1, 1), season(1, 2, 2, 2, false)],
};

const seerr = {
  title: "Film",
  releaseDate: "2025-01-02",
  runtime: 110,
  genres: [{ name: "Drama" }],
  productionCompanies: [{ name: "Seerr Studio" }],
  posterPath: "/p.jpg",
  backdropPath: "/b.jpg",
  mediaInfo: {
    status: 3,
    mediaUrl: "https://app.plex.tv/x",
    jellyfinMediaId: "jf1",
    requests: [
      { status: 2, createdAt: "2026-01-02", requestedBy: { id: 1, displayName: "Cleo" } },
      { status: 3, createdAt: "2026-01-03", requestedBy: { id: 2, plexUsername: "milo" } },
      { status: 1, createdAt: "2026-01-04", is4k: true, requestedBy: { id: 3 } },
    ],
  },
};

const historyRows = [
  { id: 1, eventType: "grabbed", date: "2026-01-01", sourceTitle: "Film.2025", data: { indexer: "Northgate" } },
  { id: 2, eventType: "downloadFolderImported", date: "2026-01-02" },
  { id: 3, eventType: "movieFileRenamed", date: "2026-01-03" },
  { id: 4, eventType: "downloadFailed", date: "2026-01-04", data: { indexer: "Prowlarr" } },
  { id: 5, eventType: "episodeFileDeleted", date: "2026-01-05", episode: { seasonNumber: 2, episodeNumber: 4 }, quality: { quality: { name: "HD" } } },
];

/** What the arr answers, by the start of the path; an Error is thrown. */
let arr: Record<string, unknown>;
function answers(path: string): unknown {
  const key = Object.keys(arr).find((k) => path.startsWith(k));
  if (!key) throw new Error(`unexpected ${path}`);
  const value = arr[key];
  if (value instanceof Error) throw value;
  return value;
}

const item = (over: Partial<DownloadItem> = {}): DownloadItem => ({
  key: "radarr:hash",
  serviceId: "radarr",
  queueIds: [4],
  downloadId: "hash",
  title: "Film",
  release: "Film.2025",
  tmdbId: 100,
  pct: 64,
  etaSec: 840,
  sizeBytes: 10,
  leftBytes: 4,
  state: "downloading",
  ...over,
});
const queue = (items: DownloadItem[] = [], ok = true) =>
  vi.mocked(getDownloads).mockResolvedValue({ items, sources: [{ id: "radarr", name: "Radarr", ok }], importedToday: 0 });

const config = (id: string, name: string, active = true) => ({ id, name, active, cat: "automation", host: `${id}.lan` });
const configs = [config("radarr", "Radarr"), config("sonarr", "Sonarr"), config("overseerr", "Overseerr"), config("plex", "Plex")];

const user = (over: Partial<AppUser> = {}, role: "admin" | "user" = "admin") =>
  ({ id: "u1", role, groups: [], levels: levelsFor(role), ...over }) as AppUser;
const member = (library: "read" | "write" = "read", downloads: "none" | "read" = "none") =>
  user({ levels: { ...levelsFor("user"), library, downloads } }, "user");
const sees = (...hidden: string[]) => vi.mocked(getServiceAccess).mockResolvedValue((s) => !hidden.includes(s.id));

const movieFor = async (who: AppUser = user()) => titleForViewer((await getMovieTitle(100))!, who);
const seriesFor = async (who: AppUser = user()) => titleForViewer((await getSeriesTitle(200))!, who);

beforeEach(() => {
  vi.clearAllMocks();
  clearTtlCache();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  arr = {
    "/api/v3/movie?": [movie],
    "/api/v3/movie/lookup": { ...movie, id: 0, images: [{ coverType: "poster", remoteUrl: "https://image/p.jpg" }] },
    "/api/v3/history": historyRows,
    "/api/v3/series?": [series],
    "/api/v3/series/lookup": [{ ...series, id: undefined }],
    "/api/v3/episodefile": [
      { quality: { quality: { name: "WEBDL-1080p", resolution: 1080 } }, mediaInfo: { audioLanguages: "ger" } },
      { quality: { quality: { name: "HDTV-720p" } }, mediaInfo: { audioLanguages: "jpn", resolution: "1280x720", videoDynamicRangeType: "HLG" } },
      { quality: { quality: { name: "WEBDL-1080p", resolution: 1080 } }, mediaInfo: { audioLanguages: "eng", videoDynamicRangeType: "HDR10Plus" } },
    ],
  };
  up.arr.mockImplementation(async (_id: string, path: string) => answers(path));
  up.overseerr.mockResolvedValue(seerr);
  vi.mocked(getServiceConfigs).mockResolvedValue(configs as never);
  vi.mocked(getServiceSecret).mockResolvedValue("key" as never);
  vi.mocked(resolveOverseerrUserId).mockResolvedValue({ id: 1, failed: false });
  sees();
  queue();
});

afterEach(() => vi.useRealTimers());

describe("a movie in the library", () => {
  it("has the details, the file, the request, the history and the links", async () => {
    const title = await movieFor();
    expect(title).toMatchObject({
      kind: "movie",
      tmdbId: 100,
      title: "Film",
      year: 2025,
      runtime: 118,
      studio: "Studio",
      serviceId: "radarr",
      releaseDates: { digital: "2025-10-02" },
      libraryKnown: true,
      unavailable: [],
      incomplete: false,
      links: { plexUrl: "https://app.plex.tv/x", jellyfinItemId: "jf1", arrDeepPath: "/movie/film-100" },
      request: { status: "processing", requestedBy: "Cleo", requestedAt: "2026-01-02", own: true },
    });
    expect(title.poster).toContain("svc=radarr");
    expect(title.background).toContain("&kind=backdrop");
    expect(title.library).toEqual({
      id: 7,
      monitored: true,
      qualityProfile: "Ultra-HD",
      path: "/data/movies/Film",
      sizeBytes: 500,
      state: "available",
      file: {
        quality: "WEBDL-2160p",
        resolution: "2160p",
        dynamicRange: "Dolby Vision",
        sound: "TrueHD Atmos 7.1",
        audioLanguages: ["English", "German"],
        subtitles: ["English", "French"],
        release: "Film.2025.2160p",
      },
    });
    expect(title.history.map((e) => [e.id, e.event])).toEqual([
      [5, "deleted"],
      [4, "failed"],
      [2, "imported"],
      [1, "grabbed"],
    ]);
    expect(title.history[0]).toMatchObject({ episode: "S02E04", quality: "HD" });
    expect(title.history[3]).toMatchObject({ release: "Film.2025", indexer: "Northgate" });
  });

  it("reads one record, and keeps 25 events at most", async () => {
    arr["/api/v3/history"] = Array.from({ length: 30 }, (_, i) => ({ id: i, eventType: "grabbed" }));
    expect((await movieFor()).history).toHaveLength(25);
    const paths = up.arr.mock.calls.map((c) => c[1]);
    expect(paths).toContain("/api/v3/movie?tmdbId=100");
    expect(paths).toContain("/api/v3/history/movie?movieId=7");
    expect(paths).not.toContain("/api/v3/movie");
  });

  it.each([
    [{ hasFile: false, monitored: true, movieFile: undefined }, "missing"],
    [{ hasFile: false, monitored: false, movieFile: undefined }, "unmonitored"],
  ])("without a file (%o) is %s", async (over, state) => {
    arr["/api/v3/movie?"] = [{ ...movie, ...over, qualityProfileId: undefined }];
    expect((await movieFor()).library).toMatchObject({ state, file: null, qualityProfile: undefined });
  });

  it("is downloading with a matching item, under the key of /api/downloads", async () => {
    queue([item({ tmdbId: 999 }), item()]);
    expect((await movieFor()).library).toMatchObject({
      state: "downloading",
      download: { key: "radarr:hash", pct: 64, etaSec: 840, sizeBytes: 10 },
    });
    expect((await movieFor(member("read", "read"))).library!.download!.key).toBe("radarr:q4");
    sees("radarr");
    expect((await movieFor(member("read", "read"))).library!.download!.key).toBe("s6:q4");
    const without = (await movieFor(member())).library!.download!;
    expect(without.key).toBeUndefined();
    expect(without.pct).toBe(64);
  });
});

describe("a series", () => {
  it("has both ids, its seasons in order and one file for all episodes", async () => {
    const title = await seriesFor();
    expect(title).toMatchObject({ kind: "series", tvdbId: 200, tmdbId: 300, network: "Net", serviceId: "sonarr" });
    expect(title.links.arrDeepPath).toBe("/series/show");
    expect(title.library!.state).toBe("partial");
    expect(title.library!.sizeBytes).toBe(40);
    expect(title.library!.seasons!.map((s) => s.number)).toEqual([0, 1, 2]);
    expect(title.library!.seasons![2]).toEqual({ number: 2, monitored: true, episodeFileCount: 2, episodeCount: 4, totalEpisodeCount: 8, sizeBytes: 20 });
    expect(title.library!.file).toMatchObject({ quality: "WEBDL-1080p", dynamicRange: "SDR", audioLanguages: ["German", "Japanese", "English"] });
    expect(up.overseerr.mock.calls[0][0]).toBe("http://seerr/api/v1/tv/300");
  });

  it.each([
    ["available", true, [season(1, 2, 2, 8)]],
    ["partial", true, [season(1, 2, 2, 2), season(2, 0, 0, 8, false)]],
    ["missing", true, [season(1, 0, 4, 8), season(0, 1, 1, 1)]],
    ["unmonitored", false, [season(1, 0, 0, 8, false)]],
  ])("is %s", async (state, monitored, seasons) => {
    arr["/api/v3/series?"] = [{ ...series, monitored, seasons }];
    arr["/api/v3/episodefile"] = [];
    expect((await seriesFor()).library).toMatchObject({ state, file: null });
  });

  it("is downloading by its TVDB id", async () => {
    queue([item({ serviceId: "sonarr", tvdbId: 200, tmdbId: undefined, key: "sonarr:x" })]);
    expect((await seriesFor()).library!.state).toBe("downloading");
  });

  it("says so when the episode files don't answer", async () => {
    arr["/api/v3/episodefile"] = new Error("boom");
    const title = await seriesFor();
    expect(title.library!.file).toBeNull();
    expect(title.unavailable).toEqual(["Sonarr"]);
  });
});

describe("a title that isn't there", () => {
  it("gets a movie's details from the lookup", async () => {
    arr["/api/v3/movie?"] = [];
    const title = await movieFor();
    expect(title).toMatchObject({ title: "Film", library: null, libraryKnown: true, history: [], poster: "https://image/p.jpg" });
    expect(title.links.arrDeepPath).toBeUndefined();
    expect(up.arr.mock.calls.map((c) => c[1])).toContain("/api/v3/movie/lookup/tmdb?tmdbId=100");
  });

  it("gets a series' details, TMDB id included, from the lookup", async () => {
    arr["/api/v3/series?"] = [];
    const title = await seriesFor();
    expect(title).toMatchObject({ title: "Show", tmdbId: 300, library: null });
    expect(up.arr.mock.calls.map((c) => c[1])).toContain("/api/v3/series/lookup?term=tvdb:200");
  });

  it("doesn't ask the queue, so a queue that fails leaves nothing incomplete", async () => {
    arr["/api/v3/movie?"] = [];
    vi.mocked(getDownloads).mockRejectedValue(new Error("down"));
    expect(await movieFor()).toMatchObject({ library: null, incomplete: false });
    expect(getDownloads).not.toHaveBeenCalled();
  });

  it("is unknown when nobody knows it", async () => {
    arr["/api/v3/movie?"] = [];
    arr["/api/v3/movie/lookup"] = new IntegrationError("radarr", "no", 404);
    up.overseerr.mockRejectedValue(new IntegrationError("overseerr", "no", 404));
    expect(await getMovieTitle(100)).toBeNull();
    arr["/api/v3/series?"] = [];
    arr["/api/v3/series/lookup"] = [];
    expect(await getSeriesTitle(200)).toBeNull();
  });

  it("is unknown when Radarr is down and Overseerr doesn't know it", async () => {
    arr = { "/api/v3/movie": new Error("down") };
    up.overseerr.mockRejectedValue(new IntegrationError("overseerr", "no", 404));
    expect(await getMovieTitle(100)).toBeNull();
  });
});

describe("a service that fails", () => {
  it("Overseerr: no request and no watch links, and it is named", async () => {
    up.overseerr.mockRejectedValue(new Error("timeout"));
    const title = await movieFor();
    expect(title).toMatchObject({ request: null, unavailable: ["Overseerr"], incomplete: true, links: { arrDeepPath: "/movie/film-100" } });
    expect(title.links.plexUrl).toBeUndefined();
  });

  it("Radarr: a movie is still described by Overseerr", async () => {
    arr = { "/api/v3/movie": new Error("down") };
    queue([], false);
    const title = await movieFor();
    expect(title).toMatchObject({ title: "Film", year: 2025, studio: "Seerr Studio", library: null, libraryKnown: false, unavailable: ["Radarr"] });
    expect(title.poster).toBe("/api/artwork?svc=overseerr&ref=%2Fp.jpg");
  });

  it("Sonarr: a series has no details, only the fact", async () => {
    arr = { "/api/v3/series": new Error("down") };
    const title = await seriesFor();
    expect(title.title).toBeUndefined();
    expect(title).toMatchObject({ tvdbId: 200, libraryKnown: false, unavailable: ["Sonarr"], request: null });
    expect(up.overseerr).not.toHaveBeenCalled();
  });

  it("history, the queue and the quality profiles only take their own part away", async () => {
    arr["/api/v3/history"] = new Error("down");
    vi.mocked(getDownloads).mockRejectedValue(new Error("down"));
    vi.mocked(arrQualityProfileMap).mockRejectedValueOnce(new Error("down"));
    const title = await movieFor();
    expect(title.history).toEqual([]);
    expect(title.library).toMatchObject({ state: "available", qualityProfile: undefined });
    expect(title.unavailable).toEqual(["Radarr"]);
  });

  it("without any of them set up there is nothing to know", async () => {
    vi.mocked(getServiceSecret).mockResolvedValue(null as never);
    expect(await getMovieTitle(100)).toBeNull();
    expect(up.arr).not.toHaveBeenCalled();
  });

  it("without Overseerr the request is null", async () => {
    vi.mocked(getServiceConfigs).mockResolvedValue([config("radarr", "Radarr"), config("overseerr", "Overseerr", false)] as never);
    expect((await movieFor()).request).toBeNull();
    expect(up.overseerr).not.toHaveBeenCalled();
  });
});

describe("what a person gets", () => {
  it("with library read: no path, release, record id or history, only their own request", async () => {
    const title = await movieFor(member());
    expect(title.library).not.toHaveProperty("id");
    expect(title.library).not.toHaveProperty("path");
    expect(title.library!.file).not.toHaveProperty("release");
    expect(title.library!.file).not.toHaveProperty("sizeBytes");
    expect(title.library!.file).not.toHaveProperty("score");
    expect(title.history).toEqual([]);
    expect(title.links.arrDeepPath).toBeUndefined();
    expect(title.request).toMatchObject({ requestedBy: "Cleo", own: true });
    expect(JSON.stringify(title)).not.toMatch(/Film\.2025|\/data\/|film-100/);
  });

  it("leaves out other people's requests, also when the account can't be told", async () => {
    vi.mocked(resolveOverseerrUserId).mockResolvedValue({ id: 8, failed: false });
    expect((await movieFor(member())).request).toBeNull();
    vi.mocked(resolveOverseerrUserId).mockResolvedValue({ id: 1, failed: true });
    expect((await movieFor(member())).request).toBeNull();
    // Someone who manages the library sees the newest one that wasn't declined, a 4K one last.
    expect((await movieFor(member("write"))).request).toMatchObject({ requestedBy: "Cleo", own: false });
  });

  it("is not told the name of what didn't answer", async () => {
    up.overseerr.mockRejectedValue(new Error("timeout"));
    expect(await movieFor(member())).toMatchObject({ unavailable: [], incomplete: true });
  });

  it("names no hidden service, and links no hidden media server", async () => {
    up.overseerr.mockResolvedValue({ ...seerr, mediaInfo: { ...seerr.mediaInfo, requests: [] } });
    arr["/api/v3/movie?"] = [{ ...movie, path: "/data/radarr/Film" }];
    sees("radarr", "plex", "overseerr");
    const title = await movieFor(member("write"));
    expect(title.serviceId).toBe("s6");
    expect(title.poster).toContain("svc=s6");
    expect(title.links).toEqual({ jellyfinItemId: "jf1" });
    expect(title.library).not.toHaveProperty("path");

    clearTtlCache();
    arr["/api/v3/history"] = new Error("down");
    expect(await movieFor(member("write"))).toMatchObject({ unavailable: [], incomplete: true });
  });
});

describe("trailer and cast", () => {
  const extras = {
    relatedVideos: [{ site: "YouTube", type: "Trailer", key: "trailer-1", url: "https://youtu.example/upstream" }],
    credits: { cast: [{ name: "Edda", character: "Vale", order: 0, profilePath: "/e.jpg" }], crew: [{ name: "Marit", job: "Director" }] },
    createdBy: [{ name: "Arne" }],
  };
  const expected = { trailer: "https://www.youtube.com/watch?v=trailer-1", by: ["Marit"] };
  beforeEach(() => {
    up.overseerr.mockResolvedValue({ ...seerr, ...extras });
  });

  it("are there when Radarr knows the title, for a member too, with no more calls", async () => {
    const title = await movieFor(member("write"));
    expect(title).toMatchObject({ ...expected, title: "Film", cast: [{ name: "Edda", role: "Vale" }] });
    // A member gets the neutral tag in place of the service's name (lib/sourceAlias.ts).
    expect(title.cast![0].art).toBe("/api/artwork?svc=s4&kind=profile&ref=%2Fe.jpg");
    expect(JSON.stringify(title)).not.toContain("upstream");
    expect(up.overseerr).toHaveBeenCalledTimes(1);
    expect(await movieFor(member())).toMatchObject(expected);
  });

  it("don't name a hidden Overseerr in the picture's address", async () => {
    sees("overseerr");
    expect((await movieFor(member())).cast![0].art).not.toContain("overseerr");
  });

  it("are there for a title that isn't in the library yet, and when Radarr is down", async () => {
    arr["/api/v3/movie?"] = [];
    expect(await movieFor()).toMatchObject({ ...expected, library: null });
    clearTtlCache();
    arr = { "/api/v3/movie": new Error("down") };
    expect(await movieFor()).toMatchObject({ ...expected, libraryKnown: false });
  });

  it("name a series' creators", async () => {
    expect(await seriesFor()).toMatchObject({ trailer: expected.trailer, by: ["Arne"] });
  });

  it("are absent when Overseerr doesn't answer", async () => {
    up.overseerr.mockRejectedValue(new Error("timeout"));
    const title = await movieFor();
    expect(title).not.toHaveProperty("trailer");
    expect(title).not.toHaveProperty("cast");
    expect(title).not.toHaveProperty("by");
  });
});

describe("sharing reads", () => {
  it("keeps them briefly under keys with the title's id, until busted", async () => {
    expect(titleCacheKeys("movie", 100).library).toBe("title:movie:100:library");
    await getMovieTitle(100);
    const calls = up.arr.mock.calls.length;
    await getMovieTitle(100);
    expect(up.arr).toHaveBeenCalledTimes(calls);
    bustTitle("movie", 100);
    await getMovieTitle(100);
    expect(up.arr).toHaveBeenCalledTimes(calls * 2);
  });

  it("shares a slow read: its age counts from the answer", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    up.arr.mockImplementation(async (_id: string, path: string) => {
      if (path.startsWith("/api/v3/movie?")) vi.advanceTimersByTime(30_000);
      return answers(path);
    });
    await getMovieTitle(100);
    const reads = () => up.arr.mock.calls.filter((c) => c[1].startsWith("/api/v3/movie?")).length;
    expect(reads()).toBe(1);
  });

  it("reads again rather than answering with something old", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await getMovieTitle(100);
    arr["/api/v3/movie?"] = new Error("down");
    vi.advanceTimersByTime(60_000);
    expect((await getMovieTitle(100))!.failed).toEqual(["radarr"]);
  });
});

describe("GET /api/media/[kind]/[id]", () => {
  const get = (kind: string, id: string) => GET(new Request("http://x"), { params: Promise.resolve({ kind, id }) });
  const signIn = (who: AppUser) => {
    vi.mocked(auth).mockResolvedValue({ user: { id: who.id } } as never);
    vi.mocked(getSessionUser).mockResolvedValue(who);
  };

  it("401 without a session, 403 without library read", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await get("movie", "100")).status).toBe(401);
    signIn(user({ levels: { ...levelsFor("user"), library: "none" } }, "user"));
    expect((await get("movie", "100")).status).toBe(403);
    expect(up.arr).not.toHaveBeenCalled();
  });

  it.each([["music", "1"], ["movie", "0"], ["movie", "abc"], ["series", "1e3"], ["movie", "-4"]])("400 for %s/%s", async (kind, id) => {
    signIn(user());
    expect((await get(kind, id)).status).toBe(400);
  });

  it("404 for an unknown title", async () => {
    signIn(user());
    arr["/api/v3/series?"] = [];
    arr["/api/v3/series/lookup"] = [];
    expect((await get("series", "5")).status).toBe(404);
  });

  it("serves the title, shortened for the person, uncached", async () => {
    signIn(member());
    const res = await get("movie", "100");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body).toMatchObject({ title: "Film", history: [] });
    expect(body.library).not.toHaveProperty("path");
  });
});

describe("GET /api/media/{kind}/{id}?as=friend", () => {
  const read = async (query: string) =>
    (await GET(new Request(`http://aerie/api/media/movie/100${query}`), { params: Promise.resolve({ kind: "movie", id: "100" }) })).json();

  it("gives an admin what a friend gets, and only then", async () => {
    vi.mocked(getSessionUser).mockResolvedValue(user());
    // The request is someone else's.
    vi.mocked(resolveOverseerrUserId).mockResolvedValue({ id: 8, failed: false });
    const own = await read("");
    expect(own.library).toMatchObject({ qualityProfile: "Ultra-HD", path: "/data/movies/Film", file: { release: "Film.2025.2160p" } });
    expect(own.history.length).toBeGreaterThan(0);
    expect(own.request.requestedBy).toBe("Cleo");

    const previewed = await read("?as=friend");
    expect(getServiceAccess).toHaveBeenLastCalledWith(expect.objectContaining({ role: "user", groups: ["friends"] }));
    expect(previewed).toMatchObject({ title: "Film", history: [], request: null });
    for (const key of ["id", "path", "qualityProfile"]) expect(previewed.library).not.toHaveProperty(key);
    for (const key of ["release", "sizeBytes", "score"]) expect(previewed.library.file).not.toHaveProperty(key);
    vi.mocked(getSessionUser).mockResolvedValue(member());
    expect(previewed).toEqual(await read(""));
  });

  it.each(["read", "write"] as const)("changes nothing for a member with library %s", async (level) => {
    vi.mocked(getSessionUser).mockResolvedValue(member(level));
    const plain = await read("");
    expect(plain.history).toEqual([]);
    expect(await read("?as=friend")).toEqual(plain);
  });
});

describe("the file and the details, by `library` level", () => {
  it("with library read: title and season sizes, no profile, release, history or file size", async () => {
    const series = (await seriesFor(member("read"))).library!;
    expect(series.sizeBytes).toBe(40);
    expect(series.seasons!.map((season) => season.sizeBytes)).toContain(20);

    const title = await movieFor(member("read"));
    expect(title.library).toMatchObject({ sizeBytes: 500, file: { quality: expect.any(String) } });
    expect(title.library).not.toHaveProperty("qualityProfile");
    expect(title.library!.file).not.toHaveProperty("release");
    expect(title.library!.file).not.toHaveProperty("sizeBytes");
    expect(title.history).toEqual([]);
  });

  it("with library write: the profile and release too, but not what happened", async () => {
    const title = await movieFor(member("write"));
    expect(title.library).toMatchObject({ sizeBytes: 500, qualityProfile: "Ultra-HD", file: { release: expect.any(String) } });
    expect(title.history).toEqual([]);
  });
});
