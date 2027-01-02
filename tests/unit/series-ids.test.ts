// The TVDB id behind a series' link (lib/media/seriesIds.ts) and the episodes route.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { levelsFor } from "../levels";

const up = vi.hoisted(() => ({ arr: vi.fn(), overseerr: vi.fn() }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({ getServiceConfigs: vi.fn(), getServiceSecret: vi.fn() }));
vi.mock("@/lib/integrations/serviceClient", () => ({
  serviceClient: vi.fn(async () => ({ baseUrl: "http://seerr", apiKey: "k", json: up.overseerr })),
}));
vi.mock("@/lib/integrations/clients/arr", () => ({ arrGet: up.arr }));

import { NextRequest } from "next/server";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { IntegrationError } from "@/lib/integrations/http";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { clearSeriesIds, discoverSeries, namedSeries, tmdbSeries, withSeriesIds } from "@/lib/media/seriesIds";
import { getSeasonEpisodes } from "@/lib/media/episodes";
import { GET } from "@/app/api/media/episodes/route";
import { pageId } from "@/lib/media/titlePageId";

const series = [
  { id: 1, tvdbId: 11, tmdbId: 101, title: "One" },
  { id: 2, tvdbId: 22, title: "Twice (2001)" },
  { id: 3, tvdbId: 33, title: "Twice (2019)" },
  { id: 4, title: "No Id" },
];
const on = (...ids: string[]) => vi.mocked(getServiceConfigs).mockResolvedValue(ids.map((id) => ({ id, active: true })) as never);

beforeEach(() => {
  clearTtlCache();
  clearSeriesIds();
  on("sonarr", "overseerr");
  vi.mocked(getServiceSecret).mockResolvedValue("key");
  up.arr.mockReset().mockResolvedValue(series);
  up.overseerr.mockReset().mockResolvedValue({ externalIds: { tvdbId: 44 } });
});
afterEach(() => vi.useRealTimers());

const rows = (...tmdb: number[]) => tmdb.map((tmdbId) => ({ tmdbId, kind: "series" as const, tvdbId: undefined as number | undefined }));
const ids = async (tmdb: number[], waitMs?: number) => (await withSeriesIds(rows(...tmdb), tmdbSeries, waitMs)).map((r) => r.tvdbId);

describe("withSeriesIds", () => {
  it("asks Sonarr once for the list and Overseerr once per series it doesn't hold", async () => {
    expect(await ids([101, 500, 500])).toEqual([11, 44, 44]);
    expect(await ids([101, 500])).toEqual([11, 44]);
    expect(up.arr).toHaveBeenCalledTimes(1);
    expect(up.overseerr).toHaveBeenCalledTimes(1);
    expect(up.overseerr.mock.calls[0][0]).toBe("http://seerr/api/v1/tv/500");
  });

  it("remembers that there is none, and leaves the row without one", async () => {
    up.overseerr.mockResolvedValueOnce({}).mockRejectedValueOnce(new IntegrationError("overseerr", "gone", 404));
    expect(await ids([501, 502])).toEqual([undefined, undefined]);
    up.overseerr.mockRejectedValue(new Error("down"));
    expect(await ids([501, 502, 503])).toEqual([undefined, undefined, undefined]);
    expect(await ids([501, 502, 503])).toEqual([undefined, undefined, undefined]);
    expect(up.overseerr).toHaveBeenCalledTimes(3);
  });

  it("takes Overseerr's media record when there are no external ids", async () => {
    up.overseerr.mockResolvedValue({ mediaInfo: { tvdbId: 55 } });
    expect(await ids([504])).toEqual([55]);
  });

  it("goes by the show's name only when one series has it", async () => {
    const named = [{ kind: "series" as const, title: "one" }, { kind: "series" as const, title: "Twice" }, { kind: "movie" as const, title: "One" }];
    const out = await withSeriesIds(named as { kind: "series" | "movie"; title: string; tvdbId?: number }[], namedSeries);
    expect(out.map((r) => r.tvdbId)).toEqual([11, undefined, undefined]);
  });

  it("asks nothing for movies or rows that already have an id", async () => {
    const items = [{ id: "7", kind: "movie" as const, tvdbId: undefined }, { id: "8", kind: "series" as const, tvdbId: 9 }];
    expect(await withSeriesIds(items, discoverSeries)).toEqual(items);
    expect(up.arr).not.toHaveBeenCalled();
    expect(discoverSeries({ id: "8", kind: "series" })).toEqual({ tmdbId: 8 });
  });

  it("links nothing without Sonarr, which a series' page needs", async () => {
    on("overseerr");
    expect(await ids([101, 500])).toEqual([undefined, undefined]);
    expect(up.overseerr).not.toHaveBeenCalled();
    vi.mocked(getServiceSecret).mockResolvedValue(null);
    on("sonarr", "overseerr");
    expect(await ids([101])).toEqual([undefined]);
  });

  it("does without Overseerr, or when the reads fail", async () => {
    on("sonarr");
    expect(await ids([101, 505])).toEqual([11, undefined]);
    clearTtlCache();
    up.arr.mockRejectedValue(new Error("down"));
    on("sonarr", "overseerr");
    // Sonarr is there but slow or failing: Overseerr still says where the page is.
    expect(await ids([101])).toEqual([44]);
    clearSeriesIds();
    vi.mocked(getServiceConfigs).mockRejectedValue(new Error("db"));
    expect(await ids([101])).toEqual([undefined]);
  });

  it("does not wait for a slow upstream, and has the answer the next time", async () => {
    let answer: (v: unknown) => void = () => {};
    up.overseerr.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    expect(await ids([506], 20)).toEqual([undefined]);
    answer({ externalIds: { tvdbId: 66 } });
    await new Promise((r) => setTimeout(r, 0));
    expect(await ids([506], 20)).toEqual([66]);
    expect(up.overseerr).toHaveBeenCalledTimes(1);
  });

  it("asks at most four at a time", async () => {
    let active = 0;
    let most = 0;
    up.overseerr.mockImplementation(async () => {
      most = Math.max(most, ++active);
      await new Promise((r) => setTimeout(r, 2));
      active--;
      return { externalIds: { tvdbId: 1 } };
    });
    await ids(Array.from({ length: 12 }, (_, i) => 600 + i));
    expect(most).toBe(4);
  });
});

const episode = (episodeNumber: number, over = {}) => ({ id: 900 + episodeNumber, seasonNumber: 2, episodeNumber, title: `E${episodeNumber}`, airDateUtc: "2026-01-01T00:00:00Z", hasFile: true, monitored: true, ...over });

describe("season episodes", () => {
  const sonarr = (path: string) => (path.startsWith("/api/v3/series") ? [{ id: 5 }] : [episode(2, { title: "", hasFile: false, monitored: false }), episode(1), episode(9, { seasonNumber: 3 })]);
  beforeEach(() => {
    up.arr.mockReset().mockImplementation(async (_s: string, path: string) => sonarr(path));
  });

  it("lists one season in order, without record ids", async () => {
    const answer = await getSeasonEpisodes(11, 2, true);
    expect(answer).toEqual({
      ok: true,
      episodes: [
        { season: 2, episode: 1, title: "E1", airDate: "2026-01-01T00:00:00Z", hasFile: true, monitored: true },
        { season: 2, episode: 2, title: undefined, airDate: "2026-01-01T00:00:00Z", hasFile: false, monitored: false },
      ],
    });
    expect(up.arr.mock.calls[1][1]).toBe("/api/v3/episode?seriesId=5&seasonNumber=2&includeEpisodeFile=true");
  });

  it("is empty for a series that isn't in the library, and not ok when Sonarr can't say", async () => {
    up.arr.mockResolvedValue([]);
    expect(await getSeasonEpisodes(11, 2, true)).toEqual({ ok: true, episodes: [] });
    up.arr.mockRejectedValue(new Error("down"));
    expect(await getSeasonEpisodes(11, 2, true)).toEqual({ ok: false, episodes: [] });
    on("overseerr");
    expect(await getSeasonEpisodes(11, 2, true)).toEqual({ ok: false, episodes: [] });
  });

  it("leaves out what is monitored without `library` write", async () => {
    const { episodes } = await getSeasonEpisodes(11, 2, false);
    expect(episodes).toHaveLength(2);
    expect(episodes.some((e) => "monitored" in e)).toBe(false);
  });

  const ask = (query: string) => GET(new NextRequest(`http://app/api/media/episodes${query}`));
  const as = (library: "none" | "read" | "write") => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "u" } } as never);
    vi.mocked(getSessionUser).mockResolvedValue({ role: "user", levels: { ...levelsFor("user"), library } } as never);
  };

  it("needs a session and `library` read", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await ask("?seriesId=11&season=2")).status).toBe(401);
    as("none");
    expect((await ask("?seriesId=11&season=2")).status).toBe(403);
    expect(up.arr).not.toHaveBeenCalled();
  });

  it("refuses anything but a series id and a season number", async () => {
    as("read");
    for (const q of ["", "?seriesId=11", "?seriesId=0&season=1", "?seriesId=11&season=x", "?seriesId=1%262&season=1"]) expect((await ask(q)).status).toBe(400);
  });

  it("sends a reader picture and sound of a file, and no release name, size or score", async () => {
    as("read");
    const episodeFile = { size: 7, customFormatScore: 40, sceneName: "E1.DEMO", quality: { quality: { resolution: 2160 } }, mediaInfo: { audioCodec: "EAC3 Atmos", audioChannels: 5.1 } };
    up.arr.mockImplementation(async (_s: string, path: string) => (path.startsWith("/api/v3/series") ? [{ id: 5 }] : [episode(1, { overview: "About.", runtime: 52, episodeFile })]));
    const [sent] = (await (await ask("?seriesId=11&season=2")).json()).episodes;
    expect(sent).toMatchObject({ overview: "About.", runtimeMin: 52, file: { resolution: "2160p", sound: "EAC3 Atmos 5.1" } });
    for (const key of ["release", "sizeBytes", "score"]) expect(sent.file).not.toHaveProperty(key);
    expect(JSON.stringify(sent)).not.toContain("E1.DEMO");
  });

  it("answers, uncached", async () => {
    as("read");
    const res = await ask("?seriesId=11&season=2");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { episodes } = await res.json();
    expect(episodes).toHaveLength(2);
    expect(episodes[0]).not.toHaveProperty("monitored");
    as("write");
    expect((await (await ask("?seriesId=11&season=2")).json()).episodes[0].monitored).toBe(true);
  });
});

it("takes only a plain number as a page's id", () => {
  expect(pageId("9104")).toBe(9104);
  for (const raw of ["0", "09", "a", "1.5", "-1", "12345678901"]) expect(pageId(raw)).toBeUndefined();
});

it("takes a Jellyfin movie's TMDB id, and none for an episode", async () => {
  const { jellyfinRecentItem } = await import("@/lib/integrations/clients/jellyfin");
  const item = { Id: "a", Name: "Film", ProviderIds: { Tmdb: "9104" } };
  expect(jellyfinRecentItem({ ...item, Type: "Movie" }).tmdbId).toBe(9104);
  expect(jellyfinRecentItem({ ...item, Type: "Episode" }).tmdbId).toBeUndefined();
  expect(jellyfinRecentItem({ ...item, Type: "Movie", ProviderIds: undefined }).tmdbId).toBeUndefined();
});

describe("season episodes' files", () => {
  const file = { size: 7, customFormatScore: 40, quality: { quality: { name: "WEBDL-1080p", resolution: 1080 } } };
  beforeEach(() => {
    up.arr.mockReset().mockImplementation(async (_s: string, path: string) => (path.startsWith("/api/v3/series") ? [{ id: 5 }] : [episode(1, { episodeFile: file })]));
  });

  it("come with quality for everyone, size and score for `library` write only", async () => {
    const [managed] = (await getSeasonEpisodes(11, 2, true)).episodes;
    expect(managed.file).toMatchObject({ quality: "WEBDL-1080p", sizeBytes: 7, score: 40 });
    expect(up.arr.mock.calls[1][1]).toContain("includeEpisodeFile=true");
    const [read] = (await getSeasonEpisodes(11, 2, false)).episodes;
    expect(read.file).toMatchObject({ quality: "WEBDL-1080p", resolution: "1080p" });
    expect(read.file).not.toHaveProperty("sizeBytes");
    expect(read.file).not.toHaveProperty("score");
    expect(up.arr.mock.calls[3][1]).toContain("includeEpisodeFile=true");
  });
});
