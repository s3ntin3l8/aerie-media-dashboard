// The demo's title records (scripts/demo/library.mjs), read by the real title reader over real HTTP.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mockEnv } from "./clientsMocks";

const demo = vi.hoisted(() => ({ url: "" }));

vi.mock("@/lib/integrations/registry", async () => {
  const { SERVICES } = await import("../../scripts/demo/config.mjs");
  const key = (id: string) => SERVICES.find((s: { id: string }) => s.id === id)?.apiKey ?? null;
  return {
    getServiceConfigs: vi.fn(async () => SERVICES.map((s: { id: string; name: string }) => ({ ...s, active: true }))),
    getServiceSecret: vi.fn(async (id: string, kind?: string) => (kind && kind !== "apiKey" ? null : key(id))),
    getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `${demo.url}/${id}`, apiKey: key(id), insecureTls: false })),
    getDeploymentSetting: vi.fn(async () => null),
  };
});
vi.mock("@/lib/env", () => mockEnv());

import { getMovieTitle, getSeriesTitle } from "@/lib/media/title";
import { getSeasonEpisodes } from "@/lib/media/episodes";
import { discoverSeries, namedSeries, withSeriesIds } from "@/lib/media/seriesIds";
import { startUpstream } from "../../scripts/demo/upstream.mjs";
import { tvdbIdOf } from "../../scripts/demo/catalog.mjs";

const now = Date.parse("2026-10-26T12:00:00Z");
let upstream: { url: string; close: () => Promise<void> };

beforeAll(async () => {
  upstream = await startUpstream({ port: 0, clock: () => now });
  demo.url = upstream.url;
});
afterAll(async () => {
  await upstream.close();
});

describe("demo title records", () => {
  it("has Night Tram to Veldt on its way", async () => {
    const title = await getMovieTitle(9104);
    expect(title).toMatchObject({ title: "Night Tram to Veldt", library: { state: "downloading", file: { quality: "Bluray-1080p" } }, failed: [] });
    expect(title!.download!.pct).toBeGreaterThan(0);
    expect(title!.requests[0]).toMatchObject({ name: "Demo Admin", status: "processing" });
    expect(title!.history.map((e) => e.event)).toEqual(["grabbed"]);
  });

  it("has a movie with a file", async () => {
    const title = await getMovieTitle(9101);
    expect(title).toMatchObject({
      library: { state: "available", qualityProfile: "Ultra-HD", file: { dynamicRange: "Dolby Vision", audioLanguages: ["English", "German"] } },
      plexUrl: expect.stringContaining("9101"),
      failed: [],
    });
    expect(title!.poster).toContain("svc=radarr");
    expect(title!.history.map((e) => e.event)).toEqual(["imported", "grabbed"]);
  });

  it("has a series with several seasons", async () => {
    const title = await getSeriesTitle(tvdbIdOf(9201));
    expect(title).toMatchObject({ title: "Harbour Lights", tmdbId: 9201, library: { state: "partial" }, failed: [] });
    expect(title!.library!.seasons).toHaveLength(3);
    expect(title!.library!.file!.quality).toBe("WEBDL-2160p");
    expect(title!.history[0].episode).toBe("S01E01");
  });

  it("looks up what isn't in the library, and knows nothing else", async () => {
    expect(await getMovieTitle(9103)).toMatchObject({ title: "Fourth Ferry", library: null, libraryKnown: true, failed: [] });
    expect(await getSeriesTitle(tvdbIdOf(9208))).toMatchObject({ title: "The Paper Harbour", library: null, failed: [] });
    expect(await getMovieTitle(4242)).toBeNull();
    expect(await getSeriesTitle(4242)).toBeNull();
  });

  it("lists a season's episodes, the ones here first", async () => {
    const { ok, episodes } = await getSeasonEpisodes(tvdbIdOf(9201), 3, true);
    expect(ok).toBe(true);
    expect(episodes).toHaveLength(10);
    expect(episodes.filter((e) => e.hasFile)).toHaveLength(4);
  });

  it("finds a series' TVDB id through Sonarr and Overseerr", async () => {
    const found = await withSeriesIds([9201, 9208].map((id) => ({ id: String(id), kind: "series" as const, tvdbId: undefined as number | undefined })), discoverSeries);
    expect(found.map((s) => s.tvdbId)).toEqual([tvdbIdOf(9201), tvdbIdOf(9208)]);
    const [named] = await withSeriesIds([{ title: "Harbour Lights", kind: "series" as const, tvdbId: undefined as number | undefined }], namedSeries);
    expect(named.tvdbId).toBe(tvdbIdOf(9201));
  });
});
