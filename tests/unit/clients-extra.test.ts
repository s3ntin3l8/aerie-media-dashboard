import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockHttp, mockClientsRegistry, mockEnv } from "./clientsMocks";

// Same harness as clients-media.test.ts: stub the HTTP layer + registry creds so the real
// normalizers run against controlled upstream payloads, with no DB or network.
vi.mock("@/lib/integrations/http", () => mockHttp());
vi.mock("@/lib/integrations/registry", () => mockClientsRegistry());
vi.mock("@/lib/env", () => mockEnv());

import { fetchJson } from "@/lib/integrations/http";
import { getServiceCredentials } from "@/lib/integrations/registry";
import {
  clearCache,
  tautulliPlays24h, tautulliUsers, tautulliStreamHistory,
  listenarrHealth,
  overseerrIssues, overseerrVersion, overseerrPopularMovies,
} from "@/lib/integrations/clients";

const mockJson = vi.mocked(fetchJson);
beforeEach(() => {
  vi.clearAllMocks();
  clearCache();
  vi.mocked(getServiceCredentials).mockResolvedValue({ baseUrl: "http://svc", apiKey: "key", insecureTls: false } as never);
});

describe("tautulliPlays24h", () => {
  it("buckets in-window records into the current hour and ignores stale ones", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    mockJson.mockResolvedValue({ response: { data: { data: [
      { started: nowSec - 60 },              // current hour → last bucket
      { started: nowSec - 25 * 3600 },       // older than 24h → dropped
      { date: nowSec - 120 },                // falls back to `date`
    ] } } } as never);
    const { hourly } = await tautulliPlays24h();
    expect(hourly).toHaveLength(24);
    expect(hourly[23]).toBe(2); // both in-window plays land in the current hour
    expect(hourly.reduce((a, b) => a + b, 0)).toBe(2);
  });
});

describe("tautulliUsers", () => {
  it("blanks falsy fields and proxies the avatar thumb", async () => {
    mockJson.mockResolvedValue({ response: { data: [
      { username: "ada", friendly_name: "Ada", email: "", user_thumb: "/u" },
      { username: "bo", thumb: "/fallback" },
    ] } } as never);
    const out = await tautulliUsers();
    expect(out[0]).toMatchObject({ username: "ada", friendlyName: "Ada", email: undefined });
    expect(out[0].avatar).toContain("kind=avatar");
    expect(out[1].avatar).toContain(encodeURIComponent("/fallback")); // falls back to thumb
  });
});

describe("tautulliStreamHistory", () => {
  it("maps fields, defaults, and whitelists transcode_decision", async () => {
    mockJson.mockResolvedValue({ response: { data: { data: [
      { row_id: 1, title: "Dune", media_type: "movie", friendly_name: "Ada", started: 100, duration: 200, rating_key: "7", transcode_decision: "transcode" },
      { media_type: "episode", transcode_decision: "bogus" },
    ] } } } as never);
    const out = await tautulliStreamHistory();
    expect(out[0]).toMatchObject({ id: 1, kind: "movie", user: "Ada", ratingKey: 7, transcodeDecision: "transcode" });
    expect(out[1]).toMatchObject({ id: 0, title: "", kind: "episode", started: 0, watchedStatus: 0 });
    expect(out[1].transcodeDecision).toBeUndefined(); // unknown value rejected
  });
});

describe("listenarrHealth", () => {
  it("flags disconnected clients (error) and degraded APIs (warning), skipping disabled ones", async () => {
    mockJson.mockResolvedValue({
      status: "degraded",
      downloadClients: { clients: [{ name: "SAB", status: "disconnected" }, { name: "OK", status: "connected" }] },
      externalApis: { apis: [{ name: "MB", status: "down" }, { name: "off", status: "down", enabled: false }] },
    } as never);
    const out = await listenarrHealth();
    expect(out).toEqual([
      { svc: "listenarr", type: "error", message: "Download client SAB is disconnected" },
      { svc: "listenarr", type: "warning", message: "MB is down" },
    ]);
  });

  it("falls back to the overall status when no component explains the degradation", async () => {
    mockJson.mockResolvedValue({ status: "degraded" } as never);
    expect((await listenarrHealth())[0].message).toBe('Listenarr reports status "degraded"');
  });
});

describe("overseerrIssues", () => {
  it("uses pageInfo.results for the open count and defaults issue fields", async () => {
    mockJson.mockResolvedValue({ pageInfo: { results: 9 }, results: [{ id: 3 }] } as never);
    expect(await overseerrIssues()).toEqual({ open: 9, items: [{ id: 3, issueType: 0, status: 0 }] });
  });
});

describe("overseerrVersion", () => {
  it("strips the v prefix and shortens develop SHAs", async () => {
    mockJson.mockResolvedValueOnce({ version: "v1.2.3" } as never);
    expect(await overseerrVersion()).toBe("1.2.3");
    clearCache();
    mockJson.mockResolvedValueOnce({ version: "develop-abc1234def567" } as never);
    expect(await overseerrVersion()).toBe("develop-abc1234");
    clearCache();
    mockJson.mockResolvedValueOnce({} as never);
    expect(await overseerrVersion()).toBeNull();
  });
});

describe("overseerrPopularMovies (discover)", () => {
  it("keeps movie/tv, drops people, and maps state from mediaInfo", async () => {
    mockJson.mockResolvedValue({ results: [
      { id: 1, mediaType: "movie", title: "M", releaseDate: "2020-05-01", voteAverage: 7.84, mediaInfo: { status: 5 } },
      { id: 2, mediaType: "person", name: "Nobody" },
      { id: 3, mediaType: "tv", name: "Show", firstAirDate: "2019-01-01" },
    ] } as never);
    const out = await overseerrPopularMovies();
    expect(out.map((d) => d.id)).toEqual(["1", "3"]); // person filtered
    expect(out[0]).toMatchObject({ kind: "movie", year: 2020, rating: 7.8, state: "available" });
    expect(out[1]).toMatchObject({ kind: "series", year: 2019, rating: 0, state: null });
  });
});
