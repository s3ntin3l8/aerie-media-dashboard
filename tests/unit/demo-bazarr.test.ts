// The demo's Bazarr (scripts/demo/bazarr.mjs), read by the real clients over real HTTP.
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

import { bazarrDownloadSubtitle, bazarrOpenJobs } from "@/lib/integrations/clients/bazarrSubtitles";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { bazarrWanted } from "@/lib/integrations/clients/service-meta";
import { readSubtitles } from "@/lib/media/subtitles";
import { startUpstream } from "../../scripts/demo/upstream.mjs";
import { tvdbIdOf } from "../../scripts/demo/catalog.mjs";

let upstream: { url: string; close: () => Promise<void> };

beforeAll(async () => {
  upstream = await startUpstream({ port: 0, clock: () => Date.parse("2026-10-26T12:00:00Z") });
  demo.url = upstream.url;
});
afterAll(async () => {
  await upstream.close();
});

const missing = async (kind: "movie" | "series", id: number, season?: number) => {
  const read = await readSubtitles(kind, id, season);
  return read.state === "ok" ? read.items.map((i) => i.missing.map((m) => m.name)) : read.state;
};

describe("demo Bazarr", () => {
  it("has German missing for a movie and every second episode", async () => {
    expect(await missing("movie", 9104)).toEqual([["German"]]);
    expect((await missing("series", tvdbIdOf(9201), 3)).slice(0, 4)).toEqual([[], ["German"], [], ["German"]]);
    expect(await bazarrWanted()).toEqual({ episodes: 14, movies: 3 });
    expect(await bazarrOpenJobs()).toEqual([]);
  });

  it("finds what is asked for", async () => {
    await bazarrDownloadSubtitle({ radarrId: 9104 }, { code2: "de", forced: false, hi: false }, 5_000);
    await bazarrDownloadSubtitle({ seriesId: 9201, episodeId: 302 }, { code2: "de", forced: false, hi: false }, 5_000);
    expect(await missing("movie", 9104)).toEqual([[]]);
    clearTtlCache();
    expect((await bazarrWanted()).movies).toBe(2);
    expect((await missing("series", tvdbIdOf(9201), 3))[1]).toEqual([]);
  });
});
