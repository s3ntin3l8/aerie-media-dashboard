// Progress and time left are the download client's, not Radarr's or Sonarr's minute-old queue:
// both routes, run for real against a stubbed fetch.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "u1" } })) }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(),
  getServiceSecret: vi.fn(),
  getServiceCredentials: vi.fn(),
}));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));

import { getSessionUser } from "@/lib/session";
import { ADMIN_LEVELS } from "@/lib/auth/sections";
import { getServiceConfigs, getServiceCredentials, getServiceSecret } from "@/lib/integrations/registry";
import { GET as downloadsRoute } from "@/app/api/downloads/route";
import { GET as titleRoute } from "@/app/api/media/[kind]/[id]/route";
import { clearDownloads } from "@/lib/media/downloads";
import { clearClientReads } from "@/lib/media/downloadClients";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import type { DownloadItem } from "@/lib/media/downloadTypes";
import type { TitleDownload } from "@/lib/media/titleTypes";

const HASH = "c3".repeat(20);
const MiB = 1024 ** 2;
const SIZE = 1000 * MiB;

const record = (over: object = {}) => ({
  id: 1,
  downloadId: HASH.toUpperCase(),
  title: "Film.2025-DEMO",
  movie: { title: "Film", tmdbId: 100 },
  status: "downloading",
  protocol: "torrent",
  size: SIZE,
  sizeleft: 900 * MiB,
  estimatedCompletionTime: new Date(Date.now() + 3_600_000).toISOString(),
  ...over,
});
const usenet = (over: object = {}) => record({ downloadId: "drone-1", protocol: "usenet", ...over });
const torrent = (over: object = {}) => ({ hash: HASH, state: "downloading", dlspeed: 1000, progress: 0.25, eta: 600, ...over });
const group = (over: object = {}) => ({
  NZBID: 4,
  Status: "DOWNLOADING",
  ActiveDownloads: 4,
  FileSizeMB: 1000,
  RemainingSizeMB: 400,
  Parameters: [{ Name: "drone", Value: "drone-1" }],
  ...over,
});

let radarr: object[];
let sonarr: object[];
let torrents: object[];
let groups: object[];
let rate: number;
let down: Set<string>;
let n = 0;

const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
  const u = new URL(url);
  const host = u.hostname.split("-")[0];
  if (down.has(host)) throw new Error("ECONNREFUSED");
  if (host === "nzbget") {
    const { method } = JSON.parse(init.body as string);
    return Response.json({ result: method === "listgroups" ? groups : { DownloadRate: rate } });
  }
  if (host === "qbittorrent") {
    if (u.pathname.endsWith("/auth/login")) return new Response("Ok.", { headers: { "set-cookie": "SID=s; path=/" } });
    return Response.json(torrents);
  }
  const path = u.pathname;
  if (path === "/api/v3/queue") {
    const records = host === "radarr" ? radarr : sonarr;
    return Response.json({ records, totalRecords: records.length });
  }
  if (path === "/api/v3/movie") return Response.json([{ id: 7, tmdbId: 100, title: "Film", monitored: true }]);
  if (path === "/api/v3/series") return Response.json([{ id: 9, tvdbId: 200, title: "Show", monitored: true, seasons: [] }]);
  if (path === "/api/v3/history") return Response.json({ records: [] });
  return Response.json([]);
});

/** The next answer of a route, once the 3 seconds in which reads are shared have passed. */
function later() {
  clearDownloads();
  clearClientReads();
}
async function listed(): Promise<DownloadItem> {
  later();
  return (await (await downloadsRoute(new Request("http://aerie.example/api"))).json()).items[0];
}
async function titled(kind = "movie", id = "100"): Promise<TitleDownload> {
  later();
  const res = await titleRoute(new Request("http://aerie.test"), { params: Promise.resolve({ kind, id }) });
  return (await res.json()).library.download;
}
/** The downloads list's item, after checking that the title page says the same (it sends no `leftBytes`). */
async function both(): Promise<DownloadItem> {
  const a = await listed();
  const b = await titled();
  const numbers = ({ pct, etaSec, state }: TitleDownload) => ({ pct, etaSec, state });
  expect(numbers(b)).toEqual(numbers(a));
  return a;
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  // The queue's time left is worked out from the clock.
  vi.useFakeTimers({ toFake: ["Date"] });
  radarr = [record()];
  sonarr = [];
  torrents = [torrent()];
  groups = [group()];
  rate = 10 * MiB;
  down = new Set();
  n++; // a new host per test, so no session cookie is left over
  clearTtlCache();
  vi.mocked(getSessionUser).mockResolvedValue({ id: "u1", role: "admin", groups: [], levels: ADMIN_LEVELS } as never);
  vi.mocked(getServiceConfigs).mockResolvedValue(
    ["radarr", "sonarr", "nzbget", "qbittorrent"].map((id) => ({ id, name: id, active: true })) as never,
  );
  vi.mocked(getServiceSecret).mockResolvedValue("user:pass" as never);
  vi.mocked(getServiceCredentials).mockImplementation(
    async (id: string) => ({ baseUrl: `http://${id}-${n}.lan`, apiKey: "user:pass", insecureTls: false }) as never,
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("qBittorrent", () => {
  it("gives progress and time left, and a new value shows up with an unchanged queue", async () => {
    expect(await both()).toMatchObject({ pct: 25, leftBytes: 750 * MiB, etaSec: 600, sizeBytes: SIZE });
    torrents = [torrent({ progress: 0.4, eta: 480 })];
    expect(await both()).toMatchObject({ pct: 40, leftBytes: 600 * MiB, etaSec: 480 });
  });

  it("shows no time for its unknown value", async () => {
    torrents = [torrent({ state: "stalledDL", dlspeed: 0, eta: 8_640_000 })];
    const item = await both();
    expect(item).toMatchObject({ pct: 25, state: "downloading" });
    expect(item.etaSec).toBeUndefined();
  });

  it("gives the progress of a paused download, without a time", async () => {
    torrents = [torrent({ state: "stoppedDL" })];
    const item = await both();
    expect(item).toMatchObject({ pct: 25, leftBytes: 750 * MiB, state: "paused" });
    expect(item.etaSec).toBeUndefined();
  });

  it.each([
    ["importing", { status: "completed", trackedDownloadState: "importing" }],
    ["attention", { trackedDownloadStatus: "warning" }],
  ])("keeps the state %s and changes only the numbers", async (state, over) => {
    radarr = [record(over)];
    torrents = [torrent({ state: "uploading", progress: 1, eta: 8_640_000 })];
    expect(await both()).toMatchObject({ state, pct: 100, leftBytes: 0 });
  });

  it("leaves the queue's numbers when it doesn't answer", async () => {
    down.add("qbittorrent");
    expect(await both()).toMatchObject({ pct: 10, leftBytes: 900 * MiB, etaSec: 3600 });
  });

  it("gives a season pack the values of the whole download", async () => {
    radarr = [];
    sonarr = [1, 2, 3].map((e) =>
      record({ id: e, movie: undefined, series: { title: "Show", tvdbId: 200 }, episode: { seasonNumber: 1, episodeNumber: e } }),
    );
    const expected = { pct: 25, leftBytes: 750 * MiB, etaSec: 600, sizeBytes: SIZE, queueIds: [1, 2, 3] };
    expect(await listed()).toMatchObject(expected);
    expect(await titled("series", "200")).toMatchObject({ pct: 25, etaSec: 600, sizeBytes: SIZE });
  });
});

describe("NZBGet", () => {
  beforeEach(() => {
    radarr = [usenet()];
  });

  it("gives progress from its sizes and time left from its speed", async () => {
    expect(await both()).toMatchObject({ pct: 60, leftBytes: 400 * MiB, etaSec: 40 });
    groups = [group({ RemainingSizeMB: 200 })];
    expect(await both()).toMatchObject({ pct: 80, leftBytes: 200 * MiB, etaSec: 20 });
  });

  it("doesn't count the repair files it holds back", async () => {
    groups = [group({ Status: "UNPACKING", RemainingSizeMB: 80, PausedSizeMB: 80 })];
    radarr = [usenet({ status: "completed" })];
    expect(await both()).toMatchObject({ pct: 100, leftBytes: 0, state: "importing" });
  });

  it("gives the progress of a paused group, without a time", async () => {
    groups = [group({ Status: "PAUSED", ActiveDownloads: 0, PausedSizeMB: 400 })];
    const item = await both();
    expect(item).toMatchObject({ pct: 60, leftBytes: 400 * MiB, state: "paused" });
    expect(item.etaSec).toBeUndefined();
  });

  it("shows no time while it has no speed", async () => {
    rate = 0;
    const item = await both();
    expect(item.pct).toBe(60);
    expect(item.etaSec).toBeUndefined();
  });

  it.each([
    ["it doesn't answer", () => void down.add("nzbget")],
    ["it names no size", () => void (groups = [group({ FileSizeMB: undefined, RemainingSizeMB: undefined })])],
  ])("leaves the queue's numbers when %s", async (_why, arrange) => {
    arrange();
    expect(await both()).toMatchObject({ pct: 10, leftBytes: 900 * MiB, etaSec: 3600 });
  });
});
