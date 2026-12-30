// The demo's removing of a movie and a series, against the running fake upstream.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startUpstream } from "../../scripts/demo/upstream.mjs";

let up: { url: string; close(): Promise<void> };
beforeAll(async () => {
  up = await startUpstream({ clock: () => Date.parse("2026-03-01T12:00:00Z") });
});
afterAll(() => up.close());

const get = async (svc: string, path: string) => (await fetch(`${up.url}/${svc}/api/v3/${path}`)).json();
const send = (svc: string, method: string, path: string, body?: unknown) =>
  fetch(`${up.url}/${svc}/api/${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
const has = (list: { tmdbId: number }[], tmdbId: number) => list.some((r) => r.tmdbId === tmdbId);

describe("demo removing", () => {
  it("removes a movie from its page and the list, and takes it again", async () => {
    expect((await get("radarr", "movie/9104")).tmdbId).toBe(9104);
    expect((await send("radarr", "DELETE", "v3/movie/9104?deleteFiles=true")).status).toBe(200);
    expect(await get("radarr", "movie?tmdbId=9104")).toEqual([]);
    expect(has(await get("radarr", "movie"), 9104)).toBe(false);
    const found = await get("radarr", "movie/lookup/tmdb?tmdbId=9104");
    await send("radarr", "POST", "v3/movie", { ...found, rootFolderPath: "/data/media/movies" });
    expect(await get("radarr", "movie?tmdbId=9104")).toMatchObject([{ hasFile: false, sizeOnDisk: 0 }]);
    expect(has(await get("radarr", "movie"), 9104)).toBe(true);
  });

  it("does the same for a series, without its files the second time", async () => {
    const [before] = await get("sonarr", "series?tvdbId=79201");
    expect((await send("sonarr", "DELETE", `v3/series/${before.id}?deleteFiles=true`)).status).toBe(200);
    expect(await get("sonarr", "series?tvdbId=79201")).toEqual([]);
    expect(has(await get("sonarr", "series"), before.tmdbId)).toBe(false);
    const [found] = await get("sonarr", "series/lookup?term=tvdb:79201");
    await send("sonarr", "POST", "v3/series", { ...found, rootFolderPath: "/data/media/tv" });
    const [again] = await get("sonarr", "series?tvdbId=79201");
    expect(again.statistics).toMatchObject({ sizeOnDisk: 0, episodeFileCount: 0 });
    expect(again.seasons).toHaveLength(before.seasons.length);
    expect((await get("sonarr", `series/${before.id}`)).statistics.sizeOnDisk).toBe(0);
  });

  it("keeps the seasons of a series that was never there", async () => {
    const body = { tmdbId: 1, tvdbId: 2, title: "New", rootFolderPath: "/data/media/tv", seasons: [{ seasonNumber: 1 }] };
    const added = await (await send("sonarr", "POST", "v3/series", body)).json();
    expect(added.seasons).toMatchObject([{ seasonNumber: 1 }]);
  });

  it("has a recycle bin for movies only", async () => {
    expect((await get("radarr", "config/mediamanagement")).recycleBin).not.toBe("");
    expect((await get("sonarr", "config/mediamanagement")).recycleBin).toBe("");
  });

  it("forgets Overseerr's entry and its requests", async () => {
    const overseerr = async (path: string) => (await fetch(`${up.url}/overseerr/api/v1/${path}`)).json();
    expect((await overseerr("movie/9104")).mediaInfo.id).toBe(104);
    await send("overseerr", "DELETE", "v1/media/104");
    expect((await overseerr("movie/9104")).mediaInfo).toBeUndefined();
    expect((await overseerr("request")).results.some((r: { media: { tmdbId: number } }) => r.media.tmdbId === 9104)).toBe(false);
  });
});
