import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockHttp, mockClientsRegistry, mockEnv, MockIntegrationError } from "./clientsMocks";

vi.mock("@/lib/integrations/http", () => mockHttp());
vi.mock("@/lib/integrations/registry", () => mockClientsRegistry());
vi.mock("@/lib/env", () => mockEnv());

import { fetchJson, fetchRaw } from "@/lib/integrations/http";
import { getServiceCredentials } from "@/lib/integrations/registry";
import { nzbgetItems, qbittorrentItems } from "@/lib/integrations/clients/download";

const mockJson = vi.mocked(fetchJson);
const mockRaw = vi.mocked(fetchRaw);
let host = 0;

beforeEach(() => {
  vi.clearAllMocks();
  // A new address each time: a qBittorrent session is kept for the whole process.
  const baseUrl = `http://client-${++host}`;
  vi.mocked(getServiceCredentials).mockResolvedValue({ baseUrl, apiKey: "user:pass", insecureTls: false } as never);
});

describe("nzbgetItems", () => {
  const answer = (groups: unknown[], status: unknown) =>
    mockJson.mockImplementation((async (_url: string, o: { body?: unknown }) => ({ result: JSON.stringify(o.body).includes("listgroups") ? groups : status })) as never);

  it("reads the groups with the server's rate and pause", async () => {
    answer([{ NZBID: 4, FileSizeMB: 100, RemainingSizeMB: 25, Status: "DOWNLOADING", ActiveDownloads: 2, Parameters: [{ Name: "drone", Value: "abc" }] }], { DownloadRate: 5_000_000, DownloadPaused: true });
    expect(await nzbgetItems()).toEqual({
      items: [{ id: 4, drone: "abc", status: "DOWNLOADING", activeDownloads: 2, sizeMB: 100, leftMB: 25 }],
      rate: 5_000_000,
      held: true,
    });
  });

  it("leaves out the repair files NZBGet holds back, except in a paused group", async () => {
    const group = { FileSizeMB: 100, RemainingSizeMB: 20, PausedSizeMB: 20 };
    answer([{ ...group, NZBID: 1, Status: "DOWNLOADING" }, { ...group, NZBID: 2, Status: "PAUSED" }], {});
    const { items, rate, held } = await nzbgetItems();
    expect(items.map((i) => i.leftMB)).toEqual([0, 20]);
    expect([rate, held]).toEqual([0, false]);
  });
});

describe("qbittorrentItems", () => {
  const hash = "A".repeat(40);
  const signIn = (sid: string) =>
    mockRaw.mockResolvedValue({ status: 200, headers: { get: (k: string) => (k === "set-cookie" ? `SID=${sid}` : null) } } as never);

  it("maps the torrents, without a time left when qBittorrent doesn't know it", async () => {
    signIn("one");
    mockJson.mockResolvedValue([
      { hash, progress: 0.75, eta: 120, dlspeed: 2_097_152, state: "downloading" },
      { hash: "b".repeat(40), progress: 1, eta: 8_640_000, state: "stalledUP" },
      { hash: "all" },
    ] as never);
    expect(await qbittorrentItems()).toEqual([
      { hash: hash.toLowerCase(), state: "downloading", speed: 2_097_152, progress: 0.75, etaSec: 120 },
      { hash: "b".repeat(40), state: "stalledUP", speed: 0, progress: 1, etaSec: undefined },
    ]);
  });

  it("signs in again and retries when the session is refused", async () => {
    signIn("fresh");
    mockJson.mockRejectedValueOnce(new MockIntegrationError("qbittorrent", "HTTP 401", 401) as never).mockResolvedValueOnce([{ hash, state: "downloading" }] as never);
    expect(await qbittorrentItems()).toHaveLength(1);
    expect(mockRaw).toHaveBeenCalledTimes(2);
  });
});
