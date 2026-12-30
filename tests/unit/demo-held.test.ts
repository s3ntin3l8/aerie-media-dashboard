// The demo's adding of a movie, against the running fake upstream.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startUpstream } from "../../scripts/demo/upstream.mjs";

let up: { url: string; close(): Promise<void> };
beforeAll(async () => {
  up = await startUpstream({ clock: () => Date.parse("2026-03-01T12:00:00Z") });
});
afterAll(() => up.close());

const get = async (svc: string, path: string) => (await fetch(`${up.url}/${svc}/api/v3/${path}`)).json();

describe("demo adding", () => {
  it("offers two movie folders", async () => {
    expect((await get("radarr", "rootfolder")).map((f: { path: string }) => f.path)).toEqual(["/data/media/movies", "/data/archive/movies"]);
  });

  it("keeps an added movie, in the chosen folder and without a file", async () => {
    expect(await get("radarr", "movie?tmdbId=9103")).toEqual([]);
    const found = await get("radarr", "movie/lookup/tmdb?tmdbId=9103");
    const res = await fetch(`${up.url}/radarr/api/v3/movie`, {
      method: "POST",
      body: JSON.stringify({ ...found, qualityProfileId: 1, rootFolderPath: "/data/archive/movies", monitored: true, addOptions: { searchForMovie: true } }),
    });
    expect(res.status).toBe(200);
    const [record] = await get("radarr", "movie?tmdbId=9103");
    expect(record).toMatchObject({ id: 9103, hasFile: false, monitored: true, qualityProfileId: 1, path: "/data/archive/movies/Fourth Ferry (2022)" });
    expect(record.addOptions).toBeUndefined();
    expect(await get("radarr", "history/movie?movieId=9103")).toEqual([]);
    const listed = (await get("radarr", "movie")).filter((m: { tmdbId: number }) => m.tmdbId === 9103);
    expect(listed).toMatchObject([{ added: "2026-03-01T12:00:00.000Z", sortTitle: "fourth ferry", hasFile: false, path: record.path }]);

    // Switching its monitoring shows in the list too.
    await fetch(`${up.url}/radarr/api/v3/movie/editor`, { method: "PUT", body: JSON.stringify({ movieIds: [9103], monitored: false }) });
    expect((await get("radarr", "movie")).find((m: { tmdbId: number }) => m.tmdbId === 9103).monitored).toBe(false);
  });
});
