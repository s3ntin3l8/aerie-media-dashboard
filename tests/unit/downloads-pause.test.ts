// Pause and resume, run for real against a stubbed fetch: how a download is matched to its
// client, what is sent to NZBGet and qBittorrent, and what reaches a person's browser.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(),
  getServiceSecret: vi.fn(),
  getServiceCredentials: vi.fn(),
}));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/media/title", () => ({ bustTitle: vi.fn() }));

import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { getSessionUser } from "@/lib/session";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import { getServiceConfigs, getServiceCredentials, getServiceSecret } from "@/lib/integrations/registry";
import { pauseDownload, resumeDownload } from "@/app/(portal)/downloads/actions";
import { qbittorrentSetPaused, nzbgetSetPaused } from "@/lib/integrations/clients/download";
import { clearDownloads, getDownloads } from "@/lib/media/downloads";
import { clearClientReads, CLIENT_TIMEOUT_MS, RETRY_MS } from "@/lib/media/downloadClients";
import { redactItem } from "@/lib/data/downloads";
import type { DownloadItem } from "@/lib/media/downloadTypes";

const HASH = "a1".repeat(20);
const OTHER = "b2".repeat(20);

const as = (role: "admin" | "user", downloads: "read" | "write" = "write") =>
  vi.mocked(getSessionUser).mockResolvedValue({
    id: "u1",
    name: "Ada",
    role,
    levels: role === "admin" ? ADMIN_LEVELS : { ...NO_LEVELS, downloads },
  } as never);

const record = (id: number, downloadId: string | undefined, protocol: string, over: object = {}) => ({
  id,
  downloadId,
  title: `Film.${id}-DEMO`,
  movie: { title: `Film ${id}`, tmdbId: 900 + id },
  status: "downloading",
  protocol,
  size: 100,
  sizeleft: 50,
  ...over,
});
const group = (NZBID: number, over: object = {}) => ({ NZBID, Status: "DOWNLOADING", ActiveDownloads: 4, Parameters: [], ...over });

let queue: object[];
let groups: object[];
let torrents: { hash: string; state: string; dlspeed?: number; progress?: number }[];
let status: { DownloadRate?: number; DownloadPaused?: boolean };
let editResult: boolean;
let version: 4 | 5;
let cookieRefused: number;
let down: Set<string>;
let posts: { path: string; body: string; headers: Record<string, string> }[];
let rpcs: { method: string; params: unknown[] }[];
let logins: number;
let n = 0;

const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
  const u = new URL(url);
  const host = u.hostname.split("-")[0];
  if (down.has(host)) throw new Error("ECONNREFUSED");
  if (host === "radarr") return Response.json({ records: queue, totalRecords: queue.length });
  if (host === "nzbget") {
    const { method, params } = JSON.parse(init.body as string);
    rpcs.push({ method, params });
    return Response.json({ result: method === "listgroups" ? groups : method === "status" ? status : editResult });
  }
  if (u.pathname.endsWith("/auth/login")) {
    logins++;
    return new Response("Ok.", { headers: { "set-cookie": `SID=s${logins}; path=/` } });
  }
  if (u.pathname.endsWith("/torrents/info")) return Response.json(torrents);
  posts.push({ path: u.pathname, body: init.body as string, headers: init.headers as Record<string, string> });
  if (cookieRefused > 0) {
    cookieRefused--;
    return new Response(null, { status: 403 });
  }
  const verb = u.pathname.split("/").pop()!;
  const known = version === 5 ? ["stop", "start"] : ["pause", "resume"];
  return new Response(null, { status: known.includes(verb) ? 200 : 404 });
});

const target = (id: number, downloadId?: string) => ({
  serviceId: "radarr",
  ...(downloadId ? { downloadId } : {}),
  queueId: id,
  shown: { title: `Film ${id}`, release: `Film.${id}-DEMO` },
});
const items = async () => {
  clearDownloads();
  clearClientReads();
  return (await getDownloads()).items;
};
const edits = () => rpcs.filter((r) => r.method === "editqueue").map((r) => r.params);

beforeAll(async () => { await ensureDb(); });
beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  as("admin");
  queue = [record(1, HASH.toUpperCase(), "torrent")];
  groups = [];
  torrents = [{ hash: HASH, state: "downloading", dlspeed: 2000, progress: 0.5 }];
  status = { DownloadRate: 3000 };
  editResult = true;
  version = 5;
  cookieRefused = 0;
  down = new Set();
  posts = [];
  rpcs = [];
  logins = 0;
  n++; // a new host per test, so no session cookie is left over
  clearDownloads();
  clearClientReads();
  vi.mocked(getServiceConfigs).mockResolvedValue(
    ["radarr", "nzbget", "qbittorrent"].map((id) => ({ id, name: id, active: true })) as never,
  );
  vi.mocked(getServiceSecret).mockResolvedValue("user:pass" as never);
  vi.mocked(getServiceCredentials).mockImplementation(
    async (id: string) => ({ baseUrl: `http://${id}-${n}.lan`, apiKey: "user:pass", insecureTls: false }) as never,
  );
  await db.delete(schema.actionLog);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("matching a download to its client", () => {
  it("finds a torrent by its hash, whatever the case", async () => {
    const [item] = await items();
    expect(item.client).toEqual({ serviceId: "qbittorrent", itemId: HASH, speedBps: 2000, paused: false, pausable: true });
  });

  it("finds an NZBGet group by `drone`, else by its NZBID", async () => {
    queue = [record(1, "d4f0", "usenet"), record(2, "17", "usenet"), record(3, "18", "usenet")];
    groups = [
      group(5, { Parameters: [{ Name: "drone", Value: "d4f0" }] }),
      group(17, { Status: "PAUSED", ActiveDownloads: 0 }),
      // Has a `drone`, so its NZBID doesn't name it.
      group(18, { Parameters: [{ Name: "drone", Value: "other" }] }),
    ];
    const found = await items();
    expect(found.map((i) => [i.client?.itemId, i.state])).toEqual([["5", "downloading"], ["17", "paused"], [undefined, "downloading"]]);
  });

  it("compares `drone` as text, case included", async () => {
    queue = [record(1, "ABC", "usenet")];
    groups = [group(1, { Parameters: [{ Name: "drone", Value: "abc" }] })];
    expect((await items())[0].client).toBeUndefined();
  });

  it("shares NZBGet's one rate among the groups it is fetching", async () => {
    queue = [record(1, "1", "usenet"), record(2, "2", "usenet"), record(3, "3", "usenet")];
    groups = [group(1, { ActiveDownloads: 6 }), group(2, { ActiveDownloads: 2 }), group(3, { Status: "QUEUED", ActiveDownloads: 0 })];
    expect((await items()).map((i) => i.client?.speedBps)).toEqual([2250, 750, 0]);
  });

  it.each([
    ["pausedDL", "downloading", "paused"],
    ["stoppedDL", "queued", "paused"],
    ["downloading", "paused", "downloading"],
    ["stalledDL", "paused", "queued"],
  ])("lets the client count when it says %s and the queue %s", async (state, arr, expected) => {
    queue = [record(1, HASH, "torrent", { status: arr })];
    torrents = [{ hash: HASH, state, progress: 0.2 }];
    expect((await items())[0].state).toBe(expected);
  });

  it("leaves a stuck download stuck", async () => {
    queue = [record(1, HASH, "torrent", { trackedDownloadStatus: "warning" })];
    torrents = [{ hash: HASH, state: "pausedDL", progress: 0.2 }];
    expect((await items())[0].state).toBe("attention");
  });

  it("can't pause what has finished, or anything while NZBGet as a whole is paused", async () => {
    torrents = [{ hash: HASH, state: "uploading", progress: 1 }];
    expect((await items())[0].client?.pausable).toBe(false);
    queue = [record(1, "1", "usenet", { status: "paused" }), record(2, "2", "usenet")];
    groups = [group(1, { Status: "QUEUED" }), group(2, { Status: "PP_QUEUED" })];
    status = { DownloadPaused: true };
    const held = await items();
    expect(held.map((i) => [i.state, i.client?.pausable])).toEqual([["paused", false], ["downloading", false]]);
  });

  it("keeps the queue when the clients' setup can't be read", async () => {
    vi.mocked(getServiceSecret).mockImplementation((async (id: string) => {
      if (id !== "radarr") throw new Error("database is locked");
      return "k";
    }) as never);
    expect((await items())[0]).toMatchObject({ title: "Film 1" });
    await expect(pauseDownload(target(1, HASH.toUpperCase()))).resolves.toEqual({
      ok: false,
      message: "It couldn’t be paused. The download client didn’t answer.",
    });
  });

  it("asks NZBGet without a password, qBittorrent only with one", async () => {
    vi.mocked(getServiceSecret).mockImplementation((async (id: string) => (id === "radarr" ? "k" : null)) as never);
    expect((await items())[0].client).toBeUndefined();
    expect(logins).toBe(0);
    expect(rpcs.map((r) => r.method).sort()).toEqual(["listgroups", "status"]);
  });

  it("asks no client that is switched off", async () => {
    vi.mocked(getServiceConfigs).mockResolvedValue([{ id: "radarr", name: "Radarr", active: true }, { id: "nzbget", active: false }] as never);
    await items();
    expect(logins).toBe(0);
    expect(rpcs).toEqual([]);
  });
});

describe("a client that doesn't answer", () => {
  it("leaves the queue complete, without speed and pause, and is left alone for a while", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    down = new Set(["qbittorrent", "nzbget"]);
    const [item] = await items();
    expect(item).toMatchObject({ title: "Film 1", state: "downloading" });
    expect(item.client).toBeUndefined();

    down = new Set();
    vi.setSystemTime(Date.now() + 5_000);
    clearDownloads();
    expect((await getDownloads()).items[0].client).toBeUndefined();
    expect(logins).toBe(0);

    vi.setSystemTime(Date.now() + RETRY_MS);
    clearDownloads();
    expect((await getDownloads()).items[0].client).toBeDefined();
  });

  it("isn't waited for longer than its time limit", async () => {
    vi.stubGlobal("fetch", vi.fn((url: string) =>
      url.includes("radarr") ? Promise.resolve(Response.json({ records: queue, totalRecords: 1 })) : new Promise(() => {})));
    const before = Date.now();
    const [item] = await items();
    expect(item.client).toBeUndefined();
    expect(Date.now() - before).toBeLessThan(CLIENT_TIMEOUT_MS + 1_500);
  });
});

describe("pausing and resuming", () => {
  it.each([
    [5, ["/api/v2/torrents/stop"], ["/api/v2/torrents/start"]],
    [4, ["/api/v2/torrents/stop", "/api/v2/torrents/pause"], ["/api/v2/torrents/start", "/api/v2/torrents/resume"]],
  ] as const)("speaks to qBittorrent %i", async (v, pausing, resuming) => {
    version = v;
    await expect(pauseDownload(target(1, HASH.toUpperCase()))).resolves.toEqual({ ok: true, message: "Paused." });
    expect(posts.map((p) => p.path)).toEqual(pausing);
    const base = `http://qbittorrent-${n}.lan`;
    expect(posts[0]).toMatchObject({
      body: `hashes=${HASH}`,
      headers: { "Content-Type": "application/x-www-form-urlencoded", Referer: base, Origin: base, Cookie: "SID=s1" },
    });
    posts = [];
    await expect(resumeDownload(target(1, HASH.toUpperCase()))).resolves.toEqual({ ok: true, message: "Resumed." });
    expect(posts.map((p) => p.path)).toEqual(resuming);
    const log = await db.select().from(schema.actionLog).orderBy(schema.actionLog.id);
    expect(log.map((r) => [r.action, r.serviceId, r.ok])).toEqual([
      ["Pause download", "qbittorrent", true],
      ["Resume download", "qbittorrent", true],
    ]);
  });

  it("logs in once more when the cookie is refused, and not again after that", async () => {
    cookieRefused = 1;
    await expect(pauseDownload(target(1, HASH.toUpperCase()))).resolves.toMatchObject({ ok: true });
    expect(logins).toBe(2);
    expect(posts.map((p) => p.headers.Cookie)).toEqual(["SID=s1", "SID=s2"]);
    cookieRefused = 5;
    posts = [];
    await expect(pauseDownload(target(1, HASH.toUpperCase()))).resolves.toMatchObject({ ok: false });
    expect(posts).toHaveLength(2);
  });

  it("pauses a season pack once, by the client's own id", async () => {
    queue = [record(1, "pack", "usenet"), record(2, "pack", "usenet")];
    groups = [group(8, { Parameters: [{ Name: "drone", Value: "pack" }] })];
    await expect(pauseDownload(target(1, "pack"))).resolves.toMatchObject({ ok: true });
    await expect(resumeDownload(target(1, "pack"))).resolves.toMatchObject({ ok: true });
    expect(edits()).toEqual([["GroupPause", "", [8]], ["GroupResume", "", [8]]]);
  });

  it("counts NZBGet's `false` as a failure", async () => {
    queue = [record(1, "8", "usenet")];
    groups = [group(8)];
    editResult = false;
    as("user");
    await expect(pauseDownload({ ...target(1), serviceId: "s6" })).resolves.toEqual({
      ok: false,
      message: "It couldn’t be paused. Please try again.",
    });
    const [log] = await db.select().from(schema.actionLog);
    expect(log).toMatchObject({ serviceId: "nzbget", ok: false });
  });

  it("finds the client item itself, never one the browser names", async () => {
    torrents.push({ hash: OTHER, state: "downloading", progress: 0.5 });
    await pauseDownload({ ...target(1, HASH.toUpperCase()), itemId: OTHER, client: { itemId: OTHER } } as never);
    expect(posts.map((p) => p.body)).toEqual([`hashes=${HASH}`]);
  });

  it("sends nothing when the client hasn't got it, didn't answer or can't pause it", async () => {
    torrents = [];
    await expect(pauseDownload(target(1, HASH.toUpperCase()))).resolves.toEqual({
      ok: false,
      message: "It couldn’t be paused. It isn’t in a download client any more.",
    });
    down = new Set(["qbittorrent"]);
    await expect(resumeDownload(target(1, HASH.toUpperCase()))).resolves.toEqual({
      ok: false,
      message: "It couldn’t be resumed. The download client didn’t answer.",
    });
    down = new Set();
    torrents = [{ hash: HASH, state: "uploading", progress: 1 }];
    await expect(pauseDownload(target(1, HASH.toUpperCase()))).resolves.toEqual({ ok: false, message: "It couldn’t be paused." });
    expect(posts).toEqual([]);
  });

  it("needs downloads write", async () => {
    as("user", "read");
    await expect(pauseDownload(target(1))).resolves.toEqual({ ok: false, message: "You may not change downloads." });
    await expect(resumeDownload(target(1))).resolves.toMatchObject({ ok: false });
    expect(posts).toEqual([]);
    expect(logins).toBe(0);
  });

  it.each(["", "all", "a|b", "zz".repeat(20)])("never sends the hash %j", async (hash) => {
    await expect(qbittorrentSetPaused(hash, true)).rejects.toThrow("not a torrent hash");
    expect(posts).toEqual([]);
  });

  it.each([0, -1, 1.5, Number.NaN])("never sends the NZBID %d", async (id) => {
    await expect(nzbgetSetPaused(id, true)).rejects.toThrow("not a download id");
    expect(rpcs).toEqual([]);
  });
});

describe("what a non-admin's browser gets", () => {
  const item: DownloadItem = { key: "k", serviceId: "radarr", queueIds: [1], downloadId: HASH, title: "F", release: "R", pct: 1, sizeBytes: 1, leftBytes: 1, state: "downloading" };
  const client = { serviceId: "qbittorrent", itemId: HASH, speedBps: 5, paused: false, pausable: true } as const;
  const hidden = (ids: string[]) => ({ has: (id: string) => ids.includes(id), mentions: () => false });

  it("has speed and pause, but no hash or NZBID", () => {
    const out = redactItem({ ...item, client }, hidden([]));
    expect(out.client).toEqual({ serviceId: "qbittorrent", speedBps: 5, paused: false, pausable: true });
    expect(JSON.stringify(out)).not.toContain(HASH);
  });

  it("names a hidden client only by its alias", () => {
    expect(redactItem({ ...item, client }, hidden(["qbittorrent"])).client?.serviceId).toBe("s11");
    expect(redactItem({ ...item, client: { ...client, serviceId: undefined } }, hidden([])).client).not.toHaveProperty("serviceId");
  });
});
