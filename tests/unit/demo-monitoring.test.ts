// The demo's monitoring writes and searches, against the running fake upstream.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startUpstream } from "../../scripts/demo/upstream.mjs";
import { tvdbIdOf } from "../../scripts/demo/catalog.mjs";

let up: { url: string; close(): Promise<void> };
beforeAll(async () => {
  up = await startUpstream({ clock: () => Date.parse("2026-03-01T12:00:00Z") });
});
afterAll(() => up.close());

const get = async (svc: string, path: string) => (await fetch(`${up.url}/${svc}/api/v3/${path}`)).json();
const send = async (svc: string, method: string, path: string, body: unknown) =>
  (await fetch(`${up.url}/${svc}/api/v3/${path}`, { method, body: JSON.stringify(body) })).json();
const series = () => get("sonarr", `series?tvdbId=${tvdbIdOf(9201)}`).then((r) => r[0]);
const episode = (season: number) => get("sonarr", `episode?seriesId=9201&seasonNumber=${season}`);

describe("demo monitoring", () => {
  it("keeps what was switched", async () => {
    await send("radarr", "PUT", "movie/editor", { movieIds: [9104], monitored: false });
    expect((await get("radarr", "movie?tmdbId=9104"))[0].monitored).toBe(false);
    await send("sonarr", "PUT", "series/editor", { seriesIds: [9201], monitored: false });
    expect((await series()).monitored).toBe(false);

    const [first] = await episode(1);
    await send("sonarr", "PUT", "episode/monitor", { episodeIds: [first.id], monitored: true });
    expect((await episode(1)).map((e: { monitored: boolean }) => e.monitored).slice(0, 2)).toEqual([true, false]);

    const record = await get("sonarr", "series/9201");
    record.seasons[0].monitored = true;
    await send("sonarr", "PUT", "series/9201", record);
    expect((await series()).seasons[0].monitored).toBe(true);
    expect((await episode(1)).every((e: { monitored: boolean }) => e.monitored)).toBe(true);
  });

  it("finishes a search on the second ask", async () => {
    const { id } = await send("radarr", "POST", "command", { name: "MoviesSearch", movieIds: [9104] });
    expect((await get("radarr", `command/${id}`)).status).toBe("started");
    expect(await get("radarr", `command/${id}`)).toMatchObject({ name: "MoviesSearch", status: "completed" });
    expect((await fetch(`${up.url}/sonarr/api/v3/command/${id}`)).status).toBe(404);
  });
});

describe("demo changes of several titles", () => {
  it("keeps the quality profile the editor calls send", async () => {
    await send("radarr", "PUT", "movie/editor", { movieIds: [9101, 9104], qualityProfileId: 1 });
    expect((await get("radarr", "movie?tmdbId=9104"))[0].qualityProfileId).toBe(1);
    const movies = await get("radarr", "movie");
    expect(movies.find((m: { id: number }) => m.id === 9101).qualityProfileId).toBe(1);
    await send("sonarr", "PUT", "series/editor", { seriesIds: [9201], qualityProfileId: 1 });
    expect((await series()).qualityProfileId).toBe(1);
  });
});
