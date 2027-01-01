import { describe, it, expect, vi, beforeEach } from "vitest";

// The upstream calls behind the start page.
const { json } = vi.hoisted(() => ({ json: vi.fn() }));
vi.mock("@/lib/integrations/serviceClient", () => ({
  serviceClient: vi.fn(async (id: string) => ({ baseUrl: `http://${id}`, apiKey: "key", json })),
}));

import { clearCache, overseerrWatchlist, tautulliAddedSince, jellyfinAddedSince, sonarrEpisodeCounts, overseerrSearch } from "@/lib/integrations/clients";

beforeEach(() => {
  clearCache();
  json.mockReset();
});

describe("overseerrWatchlist", () => {
  // Braces: a function returned from beforeEach is run again as its cleanup.
  beforeEach(() => {
    json.mockResolvedValue({ results: [] });
  });

  it("asks as the person and caches per person", async () => {
    await overseerrWatchlist(4);
    await overseerrWatchlist(4);
    await overseerrWatchlist(5);
    expect(json.mock.calls.map((c) => c[1].headers["X-API-User"])).toEqual(["4", "5"]);
  });

  it("never asks without a person: that would be the administrator's list", async () => {
    expect(await overseerrWatchlist(0)).toEqual([]);
    expect(await overseerrWatchlist(undefined as never)).toEqual([]);
    expect(json).not.toHaveBeenCalled();
  });

  it("carries partly available and the wide picture", async () => {
    json.mockImplementation(async (url: string) =>
      url.includes("watchlist")
        ? { results: [{ id: 7, mediaType: "tv", name: "Kin" }] }
        : { name: "Kin", backdropPath: "/w.jpg", mediaInfo: { status: 4, externalServiceId: 3 } },
    );
    expect((await overseerrWatchlist(4))[0]).toMatchObject({ state: "partial", arrId: 3, backdrop: "/api/artwork?svc=overseerr&kind=backdrop&ref=%2Fw.jpg" });
  });
});

describe("discover results", () => {
  it("marks only a series with status 4 as partial", async () => {
    const found = { id: 1, backdropPath: "/w.jpg", mediaInfo: { status: 4 } };
    json.mockResolvedValue({ results: [{ ...found, mediaType: "tv", name: "Kin" }, { ...found, mediaType: "movie", title: "Kin" }] });
    expect((await overseerrSearch("kin")).map((i) => [i.kind, i.state])).toEqual([["series", "partial"], ["movie", "available"]]);
  });
});

describe("recently added since", () => {
  const day = 86_400;
  const now = Math.floor(Date.now() / 1000);
  const since = (now - 30 * day) * 1000;

  it("reads Tautulli in pages until it reaches past the date, and names series by their show", async () => {
    const page = (ageDays: number) =>
      Array.from({ length: 100 }, () => ({ media_type: "episode", title: "Ep", grandparent_title: "Kin", added_at: String(now - ageDays * day) }));
    json.mockImplementation(async (url: string) => ({ response: { data: { recently_added: url.endsWith("start=0") ? page(1) : [{ media_type: "season", title: "Season 2", parent_title: "Hollow", parent_rating_key: "9", added_at: String(now - 2 * day) }, ...page(40).slice(1)] } } }));
    const items = await tautulliAddedSince(since);
    expect(json).toHaveBeenCalledTimes(2);
    expect(items).toHaveLength(101);
    expect(items[0]).toMatchObject({ title: "Kin", grain: "episode" });
    expect(items[100]).toMatchObject({ title: "Hollow", grain: "season", grandparentRatingKey: "9" });
    expect(new Set(items.map((i) => i.id)).size).toBe(101);
  });

  it("reads Jellyfin with the date each item was added", async () => {
    json.mockResolvedValue({ Items: [{ Id: "a", Name: "Ep", Type: "Episode", SeriesName: "Kin", SeriesId: "s", DateCreated: new Date().toISOString() }, { Id: "b", Name: "Old", Type: "Movie", DateCreated: "2001-01-01T00:00:00Z" }] });
    const items = await jellyfinAddedSince(since);
    expect(json.mock.calls[0][0]).toContain("Fields=ProductionYear,DateCreated");
    expect(items.map((i) => i.title)).toEqual(["Kin"]);
  });
});

describe("sonarrEpisodeCounts", () => {
  it("adds up the seasons, leaving specials out", async () => {
    json.mockResolvedValue([{ id: 3, seasons: [{ seasonNumber: 0, statistics: { episodeFileCount: 2, totalEpisodeCount: 9 } }, { seasonNumber: 1, statistics: { episodeFileCount: 6, totalEpisodeCount: 8 } }, { seasonNumber: 2, statistics: { totalEpisodeCount: 2 } }, { seasonNumber: 3 }] }, { id: 4 }]);
    expect(await sonarrEpisodeCounts()).toEqual(new Map([[3, { have: 6, total: 10 }], [4, { have: 0, total: 0 }]]));
  });
});
