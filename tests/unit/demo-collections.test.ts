// The demo's film series (scripts/demo/collections.mjs), read by the real reader over real HTTP.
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

import { ADMIN_LEVELS } from "@/lib/auth/sections";
import { getCollection, getCollections } from "@/lib/media/collections";
import { getMovieTitle } from "@/lib/media/title";
import { startUpstream } from "../../scripts/demo/upstream.mjs";

const now = Date.parse("2026-10-26T12:00:00Z");
let upstream: { url: string; close: () => Promise<void> };
const admin = { role: "admin" as const, levels: ADMIN_LEVELS };

beforeAll(async () => {
  upstream = await startUpstream({ port: 0, clock: () => now });
  demo.url = upstream.url;
});
afterAll(async () => {
  await upstream.close();
});

describe("demo film series", () => {
  it("has four, one of them complete", async () => {
    const list = await getCollections("", admin);
    expect(list.items.map((c) => `${c.name} ${c.here}/${c.total}`)).toEqual([
      "Harvest Years 1/2",
      "Night Lines 1/3",
      "The Quay Mysteries 2/3",
      "The Tidewater Maps 2/2",
    ]);
  });

  it("has a missing movie to ask for, and Night Tram on its way", async () => {
    expect((await getCollection(8801, admin))!.movies.find((m) => m.title === "Fourth Ferry")).toMatchObject({ here: false, state: null });
    expect((await getCollection(8803, admin))!.movies.find((m) => m.title === "Night Tram to Veldt")).toMatchObject({ here: false, state: "approved" });
    expect((await getMovieTitle(9104))!.collection).toEqual({ tmdbId: 8803, name: "Night Lines" });
  });
});
