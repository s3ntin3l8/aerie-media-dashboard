import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MockIntegrationError, mockHttp, mockClientsRegistry, mockEnv } from "./clientsMocks";

vi.mock("@/lib/integrations/http", () => mockHttp());
vi.mock("@/lib/integrations/registry", () => ({ ...mockClientsRegistry(), getServiceConfigs: vi.fn() }));
vi.mock("@/lib/env", () => mockEnv());

import { fetchJson } from "@/lib/integrations/http";
import { getServiceConfigs, getServiceCredentials, getServiceSecret } from "@/lib/integrations/registry";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { clearDownloads, getDownloads } from "@/lib/media/downloads";

const NOW = new Date(2026, 5, 15, 12, 0, 0).getTime();

type Rec = Record<string, unknown>;
let queues: Record<string, Rec[] | Error>;
let history: Record<string, Rec[] | Error>;
let urls: string[];

const config = (id: string, name: string, active = true) => ({ id, name, active, cat: "automation", host: `${id}.example` });
const record = (id: number, over: Rec = {}): Rec => ({
  id,
  downloadId: `d${id}`,
  title: `Release.${id}`,
  size: 1000,
  sizeleft: 250,
  status: "downloading",
  trackedDownloadStatus: "ok",
  trackedDownloadState: "downloading",
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.clearAllMocks();
  clearTtlCache();
  clearDownloads();
  queues = { sonarr: [], radarr: [] };
  history = { sonarr: [], radarr: [] };
  urls = [];
  vi.mocked(getServiceConfigs).mockResolvedValue([config("sonarr", "Sonarr"), config("radarr", "Radarr")] as never);
  vi.mocked(getServiceSecret).mockImplementation(async (_id, kind) => (kind === "forwardAuth" ? null : "key"));
  vi.mocked(getServiceCredentials).mockImplementation(async (id) => ({ baseUrl: `http://${id}`, apiKey: "key", insecureTls: false }));
  vi.mocked(fetchJson).mockImplementation((async (url: string) => {
    urls.push(url);
    const { hostname, pathname, searchParams } = new URL(url);
    const from = pathname.endsWith("/history") ? history : queues;
    const all = from[hostname];
    if (all instanceof Error) throw all;
    if (from === history) return { records: all };
    const size = Number(searchParams.get("pageSize"));
    const page = Number(searchParams.get("page"));
    return { totalRecords: all.length, records: all.slice((page - 1) * size, page * size) };
  }) as never);
});
afterEach(() => vi.useRealTimers());

describe("getDownloads", () => {
  it("maps a movie with every field and asks for the movie with the queue", async () => {
    queues.radarr = [
      record(7, {
        estimatedCompletionTime: new Date(NOW + 90_000).toISOString(),
        protocol: "torrent",
        downloadClient: "qBit",
        indexer: "Idx",
        quality: { quality: { name: "Bluray-1080p" } },
        movie: { title: "A Film", year: 2025, tmdbId: 9105, images: [{ coverType: "poster", url: "/MediaCover/5/poster.jpg" }] },
      }),
    ];
    const { items, sources } = await getDownloads();
    expect(items).toEqual([
      {
        key: "radarr:d7",
        serviceId: "radarr",
        queueIds: [7],
        downloadId: "d7",
        title: "A Film",
        subtitle: "2025",
        release: "Release.7",
        tmdbId: 9105,
        art: `/api/artwork?svc=radarr&ref=${encodeURIComponent("/MediaCover/5/poster.jpg")}`,
        quality: "Bluray-1080p",
        clientName: "qBit",
        indexer: "Idx",
        protocol: "torrent",
        pct: 75,
        sizeBytes: 1000,
        leftBytes: 250,
        etaSec: 90,
        state: "downloading",
      },
    ]);
    expect(sources).toEqual([
      { id: "sonarr", name: "Sonarr", ok: true },
      { id: "radarr", name: "Radarr", ok: true },
    ]);
    expect(urls.find((u) => u.startsWith("http://radarr/api/v3/queue"))).toContain("includeMovie=true&includeUnknownMovieItems=true");
    expect(urls.find((u) => u.startsWith("http://sonarr/api/v3/queue"))).toContain(
      "includeSeries=true&includeEpisode=true&includeUnknownSeriesItems=true",
    );
  });

  it("makes one item of a season pack without adding up its size", async () => {
    queues.sonarr = Array.from({ length: 8 }, (_, i) =>
      record(i + 1, {
        downloadId: "pack",
        series: { title: "A Show", tmdbId: 9206, tvdbId: 79206 },
        episode: { seasonNumber: 1, episodeNumber: i + 1 },
      }),
    );
    const { items } = await getDownloads();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      key: "sonarr:pack",
      queueIds: [1, 2, 3, 4, 5, 6, 7, 8],
      title: "A Show",
      subtitle: "Season 1, 8 episodes",
      tmdbId: 9206,
      tvdbId: 79206,
      sizeBytes: 1000,
      leftBytes: 250,
      pct: 75,
    });
  });

  it("labels single episodes and packs over several seasons", async () => {
    queues.sonarr = [
      record(1, { episode: { seasonNumber: 2, episodeNumber: 4 } }),
      record(2, { seasonNumber: 3 }),
      record(3, {}),
      record(4, { downloadId: "both", episode: { seasonNumber: 1, episodeNumber: 1 } }),
      record(5, { downloadId: "both", episode: { seasonNumber: 2, episodeNumber: 1 } }),
      record(6, { downloadId: "none" }),
      record(7, { downloadId: "none" }),
    ];
    const { items } = await getDownloads();
    expect(items.map((i) => i.subtitle)).toEqual(["S02E04", "Season 3", undefined, "2 seasons, 2 episodes", "2 episodes"]);
  });

  it("reads every page, and stops after ten", async () => {
    queues.radarr = Array.from({ length: 201 }, (_, i) => record(i + 1));
    queues.sonarr = Array.from({ length: 2100 }, (_, i) => record(i + 1));
    const { items } = await getDownloads();
    expect(items.filter((i) => i.serviceId === "radarr")).toHaveLength(201);
    expect(items.filter((i) => i.serviceId === "sonarr")).toHaveLength(2000);
    expect(urls.filter((u) => u.startsWith("http://radarr/api/v3/queue"))).toHaveLength(2);
    expect(urls.filter((u) => u.startsWith("http://sonarr/api/v3/queue"))).toHaveLength(10);
    expect(urls.some((u) => u.includes("page=2&pageSize=200"))).toBe(true);
  });

  it.each([
    ["downloading", {}],
    ["queued", { status: "queued" }],
    ["delayed", { status: "delay", downloadId: undefined }],
    ["delayed", { status: "downloadClientUnavailable" }],
    ["paused", { status: "paused" }],
    ["importing", { trackedDownloadState: "importPending", status: "completed" }],
    ["importing", { trackedDownloadState: "importing" }],
    ["importing", { trackedDownloadState: "imported" }],
    ["attention", { trackedDownloadState: "importBlocked" }],
    ["attention", { trackedDownloadState: "failed" }],
    ["attention", { trackedDownloadState: "failedPending" }],
    ["attention", { trackedDownloadState: "ignored" }],
    ["attention", { status: "failed" }],
    ["attention", { status: "warning" }],
    ["importing", { status: "completed" }],
    ["attention", { trackedDownloadStatus: "warning" }],
    ["attention", { trackedDownloadStatus: "error", trackedDownloadState: "importPending" }],
  ])("reports %s for %o", async (state, over) => {
    queues.radarr = [record(1, over)];
    expect((await getDownloads()).items[0].state).toBe(state);
  });

  it("gives the first status message as the problem, else the error message, without links", async () => {
    const stuck = { trackedDownloadStatus: "warning" };
    queues.radarr = [
      record(1, { ...stuck, statusMessages: [{ title: "file.mkv", messages: [] }, { title: "x", messages: ["No files are eligible"] }], errorMessage: "other" }),
      record(2, { ...stuck, statusMessages: [], errorMessage: "Stalled at http://client:8080/api?apikey=abc now" }),
      record(3, { ...stuck, statusMessages: [{ title: "Only a title" }] }),
      record(4, stuck),
      record(5, { errorMessage: "ignored while fine" }),
    ];
    const { items } = await getDownloads();
    expect(items.map((i) => i.problem)).toEqual(["No files are eligible", "Stalled at … now", "Only a title", undefined, undefined]);
  });

  it("lets the one stuck episode of a pack speak for the pack", async () => {
    queues.sonarr = [
      record(1, { downloadId: "p" }),
      record(2, { downloadId: "p", trackedDownloadStatus: "warning", errorMessage: "No space" }),
    ];
    expect((await getDownloads()).items[0]).toMatchObject({ state: "attention", problem: "No space" });
  });

  it("keeps an unknown item without a movie, keyed by its queue id", async () => {
    queues.radarr = [{ id: 12, title: "Some.Release" }];
    const [item] = (await getDownloads()).items;
    expect(item).toMatchObject({ key: "radarr:q12", title: "Some.Release", release: "Some.Release", pct: 0, sizeBytes: 0, leftBytes: 0 });
    expect(item.tmdbId).toBeUndefined();
    expect(item.art).toBeUndefined();
    expect(item.subtitle).toBeUndefined();
    expect(item.downloadId).toBeUndefined();
  });

  it.each([
    [new MockIntegrationError("sonarr", "HTTP 401 for http://sonarr/x", 401), "sign-in was refused"],
    [new MockIntegrationError("sonarr", "HTTP 500 for http://sonarr/x", 500), "answered with an error (500)"],
    [new MockIntegrationError("sonarr", "This operation was aborted"), "did not answer in time"],
    [new MockIntegrationError("sonarr", "fetch failed http://sonarr"), "could not be reached"],
    [new Error("boom http://sonarr"), "could not be read"],
  ])("keeps Radarr's queue when Sonarr fails (%s)", async (failure, reason) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    queues.sonarr = failure;
    history.sonarr = failure;
    queues.radarr = [record(1)];
    const { items, sources, importedToday } = await getDownloads();
    expect(items.map((i) => i.key)).toEqual(["radarr:d1"]);
    expect(sources[0]).toEqual({ id: "sonarr", name: "Sonarr", ok: false, error: reason });
    expect(sources[1].ok).toBe(true);
    expect(importedToday).toBe(0);
  });

  it("leaves out a service that is switched off or has no key", async () => {
    vi.mocked(getServiceConfigs).mockResolvedValue([config("sonarr", "Sonarr", false), config("radarr", "Radarr")] as never);
    vi.mocked(getServiceSecret).mockResolvedValue(null);
    expect(await getDownloads()).toEqual({ items: [], sources: [], importedToday: 0 });
    expect(urls).toEqual([]);
  });

  it("counts imports since local midnight, both services together", async () => {
    const at = (hour: number) => new Date(2026, 5, 15, hour).toISOString();
    history.sonarr = [
      { id: 1, eventType: "downloadFolderImported", date: at(1) },
      { id: 2, eventType: "grabbed", date: at(2) },
      { id: 3, eventType: "downloadFolderImported", date: new Date(2026, 5, 14, 23, 59).toISOString() },
    ];
    history.radarr = [{ id: 4, eventType: "downloadFolderImported", date: at(0) }];
    expect((await getDownloads()).importedToday).toBe(2);
    expect(urls.find((u) => u.includes("/history"))).toContain("pageSize=200");
  });

  it("shares one read between callers for three seconds", async () => {
    const queueReads = () => urls.filter((u) => u.includes("/queue")).length;
    await Promise.all([getDownloads(), getDownloads()]);
    vi.advanceTimersByTime(2_999);
    await getDownloads();
    expect(queueReads()).toBe(2);
    vi.advanceTimersByTime(1);
    await getDownloads();
    expect(queueReads()).toBe(4);
  });

  it("doesn't share a read that failed outright", async () => {
    vi.mocked(getServiceConfigs).mockRejectedValueOnce(new Error("db"));
    await expect(getDownloads()).rejects.toThrow("db");
    await expect(getDownloads()).resolves.toMatchObject({ items: [] });
  });
});
