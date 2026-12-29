import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/integrations/clients", () => ({ arrMovieIndexes: vi.fn(), sonarrSeasonQuality: vi.fn(), sonarrEpisodeCounts: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({ getServiceConfigs: vi.fn() }));
vi.mock("@/lib/media/downloads", () => ({ getDownloads: vi.fn() }));

import * as C from "@/lib/integrations/clients";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { getDownloads } from "@/lib/media/downloads";
import { searchAnswers, EXTRA_WAIT_MS } from "@/lib/data/search";
import type { DiscoverItem } from "@/lib/types";

const item = (id: string, over: Partial<DiscoverItem> = {}): DiscoverItem => ({ id, title: `T${id}`, kind: "movie", year: 2025, rating: 0, state: null, overview: "", ...over });
const download = (over: Record<string, unknown>) => ({ serviceId: "radarr", tmdbId: 1, sizeBytes: 100, leftBytes: 36, state: "downloading", release: "Secret.Release", indexer: "idx", clientName: "nzb", ...over });
const files = (entries: [number, string][]) => ({ fileIndex: new Map(entries.map(([id, label]) => [id, { label }])), profileIndex: new Map(), metaIndex: new Map() });
const queue = (...items: unknown[]) => vi.mocked(getDownloads).mockResolvedValue({ items, sources: [], importedToday: 0 } as never);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getServiceConfigs).mockResolvedValue([{ id: "radarr", active: true }, { id: "sonarr", active: true }] as never);
  vi.mocked(C.arrMovieIndexes).mockResolvedValue(files([[1, "2160p Blu-ray"], [2, "1080p WEB-DL"], [3, "Unknown"]]) as never);
  vi.mocked(C.sonarrSeasonQuality).mockResolvedValue([{ season: 1, label: "2160p WEB-DL", episodeCount: 8 }] as never);
  vi.mocked(C.sonarrEpisodeCounts).mockResolvedValue(new Map([[7, { have: 6, total: 10 }]]));
  queue();
});
afterEach(() => vi.useRealTimers());

const all = { requests: true, library: true };

describe("searchAnswers", () => {
  it("adds the resolution of movies, and of series whose seasons agree", async () => {
    vi.mocked(C.sonarrSeasonQuality).mockImplementation(async (id) =>
      (id === 5 ? [{ label: "2160p WEB-DL" }, { label: "2160p Blu-ray" }] : [{ label: "2160p" }, { label: "1080p" }]) as never,
    );
    const out = await searchAnswers(
      [
        item("1", { state: "available" }),
        item("2", { state: "available" }),
        item("3", { state: "available" }),
        item("8", { kind: "series", state: "available", arrId: 5 }),
        item("9", { kind: "series", state: "available", arrId: 6 }),
      ],
      all,
    );
    expect(out.map((i) => i.quality)).toEqual(["4K", "1080p", undefined, "4K", undefined]);
  });

  it("answers without the quality when Radarr or Sonarr fails or is switched off", async () => {
    const found = [item("1", { state: "available" }), item("8", { kind: "series", state: "available", arrId: 5 })];
    vi.mocked(C.arrMovieIndexes).mockRejectedValue(new Error("down"));
    vi.mocked(C.sonarrSeasonQuality).mockRejectedValue(new Error("down"));
    expect(await searchAnswers(found, all)).toEqual(found);
    vi.mocked(getServiceConfigs).mockResolvedValue([] as never);
    vi.mocked(C.arrMovieIndexes).mockClear();
    expect(await searchAnswers(found, all)).toEqual(found);
    expect(C.arrMovieIndexes).not.toHaveBeenCalled();
    vi.mocked(getServiceConfigs).mockRejectedValue(new Error("db"));
    expect(await searchAnswers(found, all)).toEqual(found);
  });

  it("doesn't wait for a slow upstream, and keeps what arrived", async () => {
    vi.useFakeTimers();
    vi.mocked(C.sonarrSeasonQuality).mockReturnValue(new Promise(() => {}));
    vi.mocked(getDownloads).mockReturnValue(new Promise(() => {}));
    const result = searchAnswers([item("1", { state: "available" }), item("8", { kind: "series", state: "available", arrId: 5 }), item("2", { state: "approved" })], all);
    await vi.advanceTimersByTimeAsync(EXTRA_WAIT_MS);
    expect((await result).map((i) => i.quality)).toEqual(["4K", undefined, undefined]);
  });

  it("leaves the quality out without `library` read", async () => {
    const [out] = await searchAnswers([item("1", { state: "available" })], { requests: true, library: false });
    expect(out.quality).toBeUndefined();
    expect(C.arrMovieIndexes).not.toHaveBeenCalled();
  });

  it("adds episode counts to a partly available series", async () => {
    const [out] = await searchAnswers([item("8", { kind: "series", state: "partial", arrId: 7 })], all);
    expect(out.episodes).toEqual({ have: 6, total: 10 });
  });

  it("sends only a percentage, from the right service, over all its downloads", async () => {
    queue(
      download({}),
      download({ serviceId: "sonarr", tmdbId: 1, sizeBytes: 100, leftBytes: 100 }),
      download({ serviceId: "sonarr", tmdbId: 1, sizeBytes: 300, leftBytes: 100 }),
      download({ tmdbId: 2, state: "attention" }),
      download({ tmdbId: 3, leftBytes: 100 }),
    );
    const out = await searchAnswers(
      [item("1", { state: "approved" }), item("1", { kind: "series", state: "processing" }), item("2", { state: "approved" }), item("3", { state: "approved" })],
      all,
    );
    expect(out.map((i) => i.progress)).toEqual([64, 50, undefined, undefined]);
    expect(JSON.stringify(out)).not.toMatch(/Secret|idx|nzb/);
  });

  it("reads no queue when nothing is coming", async () => {
    await searchAnswers([item("1", { state: "available" })], all);
    expect(getDownloads).not.toHaveBeenCalled();
  });

  it("says nothing about requests to someone who may not read them", async () => {
    queue(download({}));
    const out = await searchAnswers([item("1", { state: "approved" }), item("2", { state: "pending" }), item("3", { state: "available" })], { requests: false, library: true });
    expect(out.map((i) => i.state)).toEqual([null, null, "available"]);
    expect(out[0].progress).toBeUndefined();
    expect(getDownloads).not.toHaveBeenCalled();
  });
});
