// The demo's release search and grab, against the running fake upstream.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startUpstream } from "../../scripts/demo/upstream.mjs";

let up: { url: string; close(): Promise<void> };
beforeAll(async () => {
  up = await startUpstream({ clock: () => Date.parse("2026-03-01T12:00:00Z") });
});
afterAll(() => up.close());

const release = (svc: string, query = "") => `${up.url}/${svc}/api/v3/release${query}`;

describe("demo releases", () => {
  it.each([
    ["radarr", "?movieId=9104", /\.\d{4}\./],
    ["sonarr", "?seriesId=9201&seasonNumber=2", /\.S02\./],
    ["sonarr", "?episodeId=92010203", /\.S02E03\./],
  ])("offers %s releases for %s, some rejected", async (svc, query, title) => {
    const list = await (await fetch(release(svc, query))).json();
    expect(list.length).toBeGreaterThanOrEqual(5);
    expect(list.filter((r: { rejected: boolean }) => r.rejected)).toHaveLength(2);
    expect(list[0].title).toMatch(title);
  });

  it("grabs what it offered and nothing else", async () => {
    const [first] = await (await fetch(release("radarr", "?movieId=9104"))).json();
    const grab = (guid: string) => fetch(release("radarr"), { method: "POST", body: JSON.stringify({ guid, indexerId: first.indexerId }) });
    expect((await grab(first.guid)).status).toBe(200);
    expect((await grab("nothing")).status).toBe(404);
  });
});
