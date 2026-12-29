// The demo upstream takes the queue changes and drops what was removed.
import { describe, it, expect, afterAll, beforeAll } from "vitest";
import { startUpstream } from "../../scripts/demo/upstream.mjs";

let demo: { url: string; close: () => Promise<void> };
beforeAll(async () => { demo = await startUpstream({ port: 0 }); });
afterAll(() => demo.close());

const queue = async (svc: string, include: string) =>
  (await (await fetch(`${demo.url}/${svc}/api/v3/queue?${include}=true`)).json()) as { totalRecords: number; records: { id: number; movieId?: number; episodeId?: number; seriesId?: number }[] };

describe("demo queue changes", () => {
  it("drops removed records and keeps the other ids", async () => {
    const before = await queue("radarr", "includeMovie");
    expect(before.records[0].movieId).toBeTruthy();
    const [first, ...rest] = before.records.map((r) => r.id);
    const res = await fetch(`${demo.url}/radarr/api/v3/queue/bulk?blocklist=true`, { method: "DELETE", body: JSON.stringify({ ids: [first] }) });
    expect(res.status).toBe(200);
    const after = await queue("radarr", "includeMovie");
    expect(after.records.map((r) => r.id)).toEqual(rest);
    expect(after.totalRecords).toBe(rest.length);
    const sonarr = await queue("sonarr", "includeSeries");
    expect(sonarr.records[0]).toMatchObject({ seriesId: expect.any(Number), episodeId: expect.any(Number) });
    expect(sonarr.records.map((r) => r.id)).toContain(first);
  });

  it("takes a grab and a search command", async () => {
    for (const path of ["queue/grab/1", "command"]) {
      expect((await fetch(`${demo.url}/sonarr/api/v3/${path}`, { method: "POST", body: "{}" })).status).toBe(200);
    }
  });
});
