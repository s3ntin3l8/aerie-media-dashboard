// The demo's history, settings and queue for choosing another release, against the running fake upstream.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startUpstream } from "../../scripts/demo/upstream.mjs";

let up: { url: string; close(): Promise<void> };
beforeAll(async () => {
  up = await startUpstream({ clock: () => Date.parse("2026-03-01T12:00:00Z") });
});
afterAll(() => up.close());

const get = async (svc: string, path: string) => (await fetch(`${up.url}/${svc}/api/v3/${path}`)).json();
const post = (svc: string, path: string, body = {}) => fetch(`${up.url}/${svc}/api/v3/${path}`, { method: "POST", body: JSON.stringify(body) });

type Event = { eventType: string; downloadId: string; episodeId?: number; data: { fileId?: string } };

describe("demo replacing a release", () => {
  it("names the file and download of a movie's import, and takes marking its grab as failed", async () => {
    const [movie] = await get("radarr", "movie?tmdbId=9101");
    const history: Event[] = await get("radarr", "history/movie?movieId=9101");
    const imported = history.find((e) => e.eventType === "downloadFolderImported")!;
    expect(imported.data.fileId).toBe(String(movie.movieFile.id));
    expect(history.filter((e) => e.eventType === "grabbed").map((e) => e.downloadId)).toEqual([imported.downloadId]);
    expect((await post("radarr", "history/failed/91011")).status).toBe(200);
    expect(await get("radarr", "config/downloadclient")).toEqual({ autoRedownloadFailed: true, autoRedownloadFailedFromInteractiveSearch: false });
  });

  it("does the same for an episode's file", async () => {
    const episodes = await get("sonarr", "episode?seriesId=9201&seasonNumber=1");
    const [first] = episodes;
    expect(first.episodeFileId).toBe(first.id);
    const history: Event[] = await get("sonarr", "history/series?seriesId=9201");
    expect(history.filter((e) => e.episodeId === first.id).map((e) => e.eventType)).toEqual(["downloadFolderImported", "grabbed"]);
  });

  it.each([
    ["radarr", "movieId=9101", "history/movie?movieId=9101"],
    ["sonarr", "episodeId=92010101", "history/series?seriesId=9201"],
  ])("shows a %s grab in the history and the queue", async (svc, searched, historyPath) => {
    const [release] = await get(svc, `release?${searched}`);
    await post(svc, "release", { guid: release.guid, indexerId: release.indexerId });
    const [newest] = await get(svc, historyPath);
    expect(newest).toMatchObject({ eventType: "grabbed", sourceTitle: release.title });
    const queue = await get(svc, "queue?pageSize=200&includeMovie=true&includeSeries=true");
    expect(queue.records.map((r: { downloadId: string }) => r.downloadId)).toContain(newest.downloadId);
    expect(queue.totalRecords).toBe(queue.records.length);
  });
});
