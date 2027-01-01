import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockHttp, mockClientsRegistry, mockEnv } from "./clientsMocks";

vi.mock("@/lib/integrations/http", () => mockHttp());
vi.mock("@/lib/integrations/registry", () => mockClientsRegistry());
vi.mock("@/lib/env", () => mockEnv());

import { fetchJson, fetchRaw } from "@/lib/integrations/http";
import { getServiceCredentials } from "@/lib/integrations/registry";
import { clearCache, arrQueue, arrHistory, arrHealth, arrDiskSpace, arrCalendar, gatusHealth } from "@/lib/integrations/clients";

const mockJson = vi.mocked(fetchJson);
const mockRaw = vi.mocked(fetchRaw);
const mockCreds = vi.mocked(getServiceCredentials);

beforeEach(() => {
  vi.clearAllMocks();
  clearCache();
  mockCreds.mockResolvedValue({ baseUrl: "http://svc/", apiKey: "key", insecureTls: false } as never);
});

describe("*arr clients", () => {
  it("arrQueue computes percent from size/sizeleft", async () => {
    mockJson.mockResolvedValue({ records: [{ title: "Rel", size: 100, sizeleft: 25, timeleft: "1h" }] } as never);
    const q = await arrQueue("radarr");
    expect(q[0]).toMatchObject({ title: "Rel", svc: "radarr", pct: 75, eta: "1h" });
  });

  it("arrHistory keeps grabbed/imported events and labels them", async () => {
    mockJson.mockResolvedValue({ records: [
      { id: 1, eventType: "grabbed", sourceTitle: "Src", date: "2020" },
      { id: 2, eventType: "downloadFolderImported", series: { title: "Show" }, date: "2021" },
      { id: 3, eventType: "downloadIgnored", date: "2022" },
    ] } as never);
    const h = await arrHistory("sonarr");
    expect(h.map((e) => e.event)).toEqual(["grabbed", "imported"]);
    expect(h[1].title).toBe("Show");
  });

  it("arrHealth maps records to HealthIssues tagged with the service", async () => {
    mockJson.mockResolvedValue([{ type: "error", message: "broken", source: "Indexer", wikiUrl: "u" }] as never);
    const issues = await arrHealth("radarr");
    expect(issues[0]).toEqual({ svc: "radarr", type: "error", message: "broken", source: "Indexer", wikiUrl: "u" });
  });

  it("arrHealth answers with what it said before, unless asked not to", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      mockJson.mockResolvedValue([{ type: "warning", message: "slow" }] as never);
      await arrHealth("sonarr");
      vi.setSystemTime(Date.now() + 10 * 60_000);
      mockJson.mockRejectedValue(new Error("down"));
      expect(await arrHealth("sonarr")).toHaveLength(1);
      await expect(arrHealth("sonarr", { stale: false })).rejects.toThrow("down");
    } finally {
      vi.useRealTimers();
    }
  });

  it("arrDiskSpace drops zero-total mounts and normalizes bytes", async () => {
    mockJson.mockResolvedValue([
      { path: "/data", label: "Data", freeSpace: 50, totalSpace: 100 },
      { path: "/empty", totalSpace: 0 },
    ] as never);
    const mounts = await arrDiskSpace("sonarr");
    expect(mounts).toEqual([{ path: "/data", label: "Data", freeBytes: 50, totalBytes: 100 }]);
  });

  it("arrCalendar (radarr) yields a movie with a deep path", async () => {
    mockJson.mockResolvedValue([{ id: 7, title: "Mov", digitalRelease: "2999-01-01", year: 2999, titleSlug: "mov" }] as never);
    const up = await arrCalendar("radarr");
    expect(up[0]).toMatchObject({ kind: "movie", title: "Mov", svc: "radarr", deepPath: "/movie/mov" });
  });

  it("arrCalendar (sonarr) yields a series with an SxxExx label", async () => {
    mockJson.mockResolvedValue([{ id: 8, airDateUtc: "2999-01-01", seasonNumber: 1, episodeNumber: 2, title: "Pilot", series: { title: "Show", titleSlug: "show" } }] as never);
    const up = await arrCalendar("sonarr");
    expect(up[0]).toMatchObject({ kind: "series", title: "Show", ep: "S01E02 · Pilot", deepPath: "/series/show" });
  });
});

describe("gatusHealth", () => {
  it("derives status, uptime, beats and last-incident from results", async () => {
    mockCreds.mockResolvedValue({ baseUrl: "http://gatus", apiKey: "k", insecureTls: false } as never);
    mockJson.mockResolvedValue([
      { name: "Plex", group: "media", results: [
        { success: true, duration: 1_000_000, timestamp: "t1" },
        { success: false, duration: 2_000_000, timestamp: "t2" },
      ] },
    ] as never);
    const [h] = await gatusHealth();
    expect(h).toMatchObject({ key: "plex", name: "Plex", status: "down", uptime: 50, ms: 2, lastIncidentAt: "t2" });
    expect(h.beats).toEqual([1, 0]);
  });

  // Gatus resolves [STATUS] to 0 when the connection fails, so `[STATUS] < 400` "passes" on a
  // refused connection. Results carrying transport errors must count as failures regardless.
  it("treats a result with transport errors as down even when Gatus marks it success", async () => {
    mockCreds.mockResolvedValue({ baseUrl: "http://gatus", apiKey: "", insecureTls: false } as never);
    mockJson.mockResolvedValue([
      { name: "sonarr.example", key: "c_sonarr", results: [
        { status: 302, success: true, duration: 1_000_000, timestamp: "t1" },
        { success: true, duration: 1_000_000, timestamp: "t2", errors: ["dial tcp: connect: connection refused"] },
      ] },
    ] as never);
    // Gatus's own aggregates are fooled too: 100% for both windows.
    mockRaw.mockImplementation(async () => new Response("1.000000") as never);
    const [h] = await gatusHealth();
    expect(h.status).toBe("down");
    expect(h.beats).toEqual([1, 0]);
    expect(h.lastIncidentAt).toBe("t2");
    // Aggregates are capped at the honest recent-window figure instead of a false 100%.
    expect(h.uptime).toBe(50);
    expect(h.uptime24h).toBe(50);
  });

  it("keeps Gatus's aggregate when it is already below the window figure", async () => {
    mockCreds.mockResolvedValue({ baseUrl: "http://gatus", apiKey: "", insecureTls: false } as never);
    // 4 of 5 recent results pass (window 80%), one masked failure present.
    const ok = { status: 200, success: true, duration: 1_000_000, timestamp: "t" };
    mockJson.mockResolvedValue([
      { name: "lossy", key: "c_lossy", results: [ok, ok, ok, ok, { success: true, duration: 1_000_000, timestamp: "t5", errors: ["EOF"] }] },
    ] as never);
    mockRaw.mockImplementation(async () => new Response("0.700000") as never);
    const [h] = await gatusHealth();
    // Math.min keeps the lower real figure (70) rather than replacing it with the window (80).
    expect(h.uptime).toBeCloseTo(70);
    expect(h.uptime24h).toBeCloseTo(70);
  });

  it("trusts Gatus's uptime aggregates when no failures are masked", async () => {
    mockCreds.mockResolvedValue({ baseUrl: "http://gatus", apiKey: "", insecureTls: false } as never);
    mockJson.mockResolvedValue([
      { name: "ok", key: "c_ok", results: [{ status: 200, success: true, duration: 1_000_000, timestamp: "t1" }] },
    ] as never);
    mockRaw.mockImplementation(async () => new Response("0.990000") as never);
    const [h] = await gatusHealth();
    expect(h.status).toBe("up");
    expect(h.uptime).toBeCloseTo(99);
    expect(h.uptime24h).toBeCloseTo(99);
  });

  it("reports an endpoint with no results as unknown, not up", async () => {
    mockCreds.mockResolvedValue({ baseUrl: "http://gatus", apiKey: "", insecureTls: false } as never);
    mockJson.mockResolvedValue([{ name: "fresh", results: [] }] as never);
    const [h] = await gatusHealth();
    expect(h.status).toBe("unknown");
    expect(h.beats).toEqual([]);
    // No fabricated 100% for an endpoint with no readings.
    expect(h.uptime).toBe(0);
  });
});
