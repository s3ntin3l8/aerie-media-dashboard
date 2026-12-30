// The library index with thousands of titles: filtered and paged in full.
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(async () => [{ id: "radarr", name: "Radarr", active: true }]),
  getServiceSecret: vi.fn(async () => "key"),
}));
vi.mock("@/lib/integrations/clients/arr", () => ({
  arrPoster: vi.fn(),
  arrQualityProfileMap: vi.fn(async () => ({})),
  // Every 5th is missing, every 7th below its cutoff; 100 titles repeat their name.
  arrGet: vi.fn(async () =>
    Array.from({ length: 5000 }, (_, i) => ({
      id: i + 1,
      tmdbId: i + 1,
      title: `Title ${String(i % 4900).padStart(4, "0")}`,
      monitored: true,
      hasFile: i % 5 !== 0,
      movieFile: i % 5 !== 0 ? { qualityCutoffNotMet: i % 7 === 0 } : undefined,
    })),
  ),
}));

import { arrGet } from "@/lib/integrations/clients/arr";
import { getLibrary, parseLibraryQuery } from "@/lib/media/library";

const read = (query: string) => getLibrary(parseLibraryQuery(new URLSearchParams(query))!, { role: "admin", groups: [] }, true);

describe("a library of 5000 titles", () => {
  it("is filtered and paged without losing or repeating one, from one read", async () => {
    const seen: number[] = [];
    let total = 0;
    for (let page = 1; page === 1 || seen.length < total; page++) {
      const answer = await read(`filter=missing&pageSize=100&page=${page}`);
      total = answer.total;
      expect(answer.items.every((i) => i.state === "missing")).toBe(true);
      seen.push(...answer.items.map((i) => i.tmdbId!));
    }
    expect(total).toBe(1000);
    expect(new Set(seen).size).toBe(1000);
    expect((await read("")).counts.movie).toEqual({ all: 5000, missing: 1000, cutoff: 572, unmonitored: 0 });
    expect((await read("q=title+0001")).items.map((i) => i.tmdbId)).toEqual([2, 4902]);
    expect(arrGet).toHaveBeenCalledTimes(1);
  });
});
