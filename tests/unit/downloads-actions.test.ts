// The download actions, run for real against a stubbed fetch: what is sent to Sonarr/Radarr,
// for whom, and that an old page never reaches a different download.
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
import { bustTitle } from "@/lib/media/title";
import { grabNow, removeDownload } from "@/app/(portal)/downloads/actions";

const as = (role: "admin" | "user", downloads: "none" | "read" | "write" = "write") =>
  vi.mocked(getSessionUser).mockResolvedValue({
    id: "u1",
    name: "Ada",
    role,
    levels: role === "admin" ? ADMIN_LEVELS : { ...NO_LEVELS, downloads },
  } as never);

const movie = (id: number, over: object = {}) => ({
  id,
  downloadId: `film-${id}`,
  title: `Film.${id}.2025-DEMO`,
  movieId: 500 + id,
  movie: { title: `Film ${id}`, tmdbId: 900 + id },
  status: "downloading",
  size: 100,
  sizeleft: 50,
  ...over,
});
const episode = (id: number, n: number, season = 2, over: object = {}) => ({
  id,
  downloadId: "pack",
  title: "Show.S02-DEMO",
  seriesId: 7,
  episodeId: 700 + n,
  seasonNumber: season,
  episode: { seasonNumber: season, episodeNumber: n },
  series: { title: "Show", tvdbId: 79206 },
  status: "downloading",
  ...over,
});

let queues: Record<string, object[]>;
let failing: (call: string) => boolean;
let sent: { call: string; body: unknown }[];
let reads: number;

const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
  const u = new URL(url);
  const call = `${init.method} ${u.hostname} ${u.pathname}${init.method === "GET" ? "" : u.search}`;
  if (failing(call)) return new Response(JSON.stringify({ message: "boom at http://radarr.lan" }), { status: 500 });
  if (init.method === "GET") {
    reads++;
    const records = queues[u.hostname.split(".")[0]];
    return Response.json({ records, totalRecords: records.length });
  }
  sent.push({ call, body: init.body ? JSON.parse(init.body as string) : undefined });
  return new Response(null, { status: 200 });
});

const shownFilm = (id: number) => ({ title: `Film ${id}`, release: `Film.${id}.2025-DEMO` });
const film = (id = 1) => ({ serviceId: "radarr", downloadId: `film-${id}`, queueId: id, shown: shownFilm(id) });
const pack = { serviceId: "sonarr", downloadId: "pack", queueId: 11, shown: { title: "Show", release: "Show.S02-DEMO" } };
const remove = (target: object, mode: string, deleteFromClient = true) =>
  removeDownload({ ...target, mode, deleteFromClient } as never);

beforeAll(async () => { await ensureDb(); });
beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  as("admin");
  queues = { radarr: [movie(1), movie(2)], sonarr: [episode(11, 1), episode(12, 2), episode(13, 3)] };
  failing = () => false;
  sent = [];
  reads = 0;
  vi.mocked(getServiceConfigs).mockResolvedValue([
    { id: "radarr", name: "Radarr", active: true },
    { id: "sonarr", name: "Sonarr", active: true },
  ] as never);
  vi.mocked(getServiceSecret).mockResolvedValue("key" as never);
  vi.mocked(getServiceCredentials).mockImplementation(async (id: string) => ({ baseUrl: `http://${id}.lan`, apiKey: "key", insecureTls: false }) as never);
  await db.delete(schema.actionLog);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const bulk = (host: string, query: string) => `DELETE ${host}.lan /api/v3/queue/bulk?${query}`;

describe("removing", () => {
  it.each([
    ["remove", true, "removeFromClient=true&blocklist=false&skipRedownload=true", "Removed."],
    ["remove", false, "removeFromClient=false&blocklist=false&skipRedownload=true", "Removed."],
    ["block", true, "removeFromClient=true&blocklist=true&skipRedownload=true", "Removed and blocked."],
  ])("%s (client: %s) sends exactly that and no search", async (mode, fromClient, query, message) => {
    await expect(remove(film(), mode, fromClient)).resolves.toEqual({ ok: true, message });
    expect(sent).toEqual([{ call: bulk("radarr", query), body: { ids: [1] } }]);
    expect(bustTitle).toHaveBeenCalledWith("movie", 901);
  });

  it("block-and-search blocks, then searches for the movie itself", async () => {
    await expect(remove(film(), "block-and-search")).resolves.toMatchObject({ ok: true });
    expect(sent).toEqual([
      { call: bulk("radarr", "removeFromClient=true&blocklist=true&skipRedownload=true"), body: { ids: [1] } },
      { call: "POST radarr.lan /api/v3/command", body: { name: "MoviesSearch", movieIds: [501] } },
    ]);
    const log = await db.select().from(schema.actionLog).orderBy(schema.actionLog.id);
    expect(log.map((r) => [r.action, r.ok])).toEqual([["Block download", true], ["Search for another release", true]]);
  });

  it("removes a season pack in one request with every id, and searches the season", async () => {
    await remove(pack, "block-and-search");
    expect(sent[0].body).toEqual({ ids: [11, 12, 13] });
    expect(sent[1].body).toEqual({ name: "SeasonSearch", seriesId: 7, seasonNumber: 2 });
    expect(sent).toHaveLength(2);
    expect(bustTitle).toHaveBeenCalledWith("series", 79206);
  });

  it("searches one episode with EpisodeSearch", async () => {
    queues.sonarr = [episode(11, 1)];
    await remove(pack, "block-and-search");
    expect(sent[1].body).toEqual({ name: "EpisodeSearch", episodeIds: [701] });
  });

  it("searches episodes of several seasons by their ids", async () => {
    queues.sonarr = [episode(11, 1), episode(12, 2, 3)];
    await remove(pack, "block-and-search");
    expect(sent[1].body).toEqual({ name: "EpisodeSearch", episodeIds: [701, 702] });
  });

  it("reads the queue again and takes the ids the download has now", async () => {
    queues.sonarr = [episode(21, 1), episode(22, 2)];
    await remove({ ...pack, queueId: 11 }, "remove");
    expect(reads).toBe(1);
    expect(sent[0].body).toEqual({ ids: [21, 22] });
  });
});

describe("a page that is out of date", () => {
  it.each([
    ["the download is gone", { ...film(), downloadId: "film-9" }],
    ["the queue id is gone", { serviceId: "radarr", queueId: 9, shown: shownFilm(1) }],
    ["the queue id now names another download", { serviceId: "radarr", queueId: 2, shown: shownFilm(1) }],
    ["the title matches but the release doesn't", { ...film(), shown: { title: "Film 1", release: "Other" } }],
    ["the release matches but the title doesn't", { ...film(), shown: { title: "Other", release: "Film.1.2025-DEMO" } }],
    ["the service is no queue", { ...film(), serviceId: "plex" }],
    ["nothing names a download", { serviceId: "radarr", shown: shownFilm(1) }],
  ])("sends nothing when %s", async (_, target) => {
    await expect(remove(target, "block-and-search")).resolves.toEqual({ ok: false, message: "That download is already gone." });
    expect(sent).toEqual([]);
  });

  it("sends nothing for a service that is switched off, or without a key", async () => {
    vi.mocked(getServiceSecret).mockResolvedValue(null as never);
    await expect(remove(film(), "remove")).resolves.toMatchObject({ ok: false });
    expect(reads).toBe(0);
  });

  it("refuses a mode it doesn't know", async () => {
    await expect(remove(film(), "everything")).resolves.toMatchObject({ ok: false });
    expect(reads).toBe(0);
  });
});

describe("who may", () => {
  it.each(["none", "read"] as const)("a person with downloads %s gets nothing done, and the queue isn't read", async (level) => {
    as("user", level);
    await expect(remove(film(), "remove")).resolves.toEqual({ ok: false, message: "You may not change downloads." });
    await expect(grabNow(film())).resolves.toMatchObject({ ok: false });
    expect(reads).toBe(0);
  });

  it("someone with write who isn't an admin acts through the alias and a queue id, on the whole pack", async () => {
    as("user");
    await remove({ serviceId: "s5", queueId: 12, shown: pack.shown }, "block-and-search");
    expect(sent[0]).toEqual({ call: bulk("sonarr", "removeFromClient=true&blocklist=true&skipRedownload=true"), body: { ids: [11, 12, 13] } });
  });

  it("gives an admin the reason without its address, and others plain words", async () => {
    failing = (call) => call.startsWith("DELETE");
    const admin = await remove(film(), "remove");
    expect(admin.ok).toBe(false);
    expect(admin.message).toContain("500");
    expect(admin.message).not.toContain("radarr.lan");
    as("user");
    await expect(remove(film(), "remove")).resolves.toEqual({ ok: false, message: "It couldn’t be removed. Please try again." });
  });

  it("says when the queue can't be read", async () => {
    as("user");
    failing = (call) => call.startsWith("GET");
    await expect(remove(film(), "remove")).resolves.toEqual({ ok: false, message: "The download list couldn’t be read. Please try again." });
    expect(sent).toEqual([]);
  });
});

describe("a search that fails after the removal", () => {
  const unsearched = "It was removed and blocked, but the search for another release couldn’t be started.";

  it("says exactly that", async () => {
    as("user");
    failing = (call) => call.startsWith("POST");
    await expect(remove(film(), "block-and-search")).resolves.toEqual({ ok: false, message: unsearched });
    expect(sent).toHaveLength(1);
    const log = await db.select().from(schema.actionLog).orderBy(schema.actionLog.id);
    expect(log.map((r) => r.ok)).toEqual([true, false]);
  });

  it("tells an admin why", async () => {
    failing = (call) => call.startsWith("POST");
    const result = await remove(film(), "block-and-search");
    expect(result.message.startsWith(unsearched)).toBe(true);
    expect(result.message).toContain("500");
  });

  it("says so too when the record names nothing to search for", async () => {
    queues.radarr = [movie(1, { movieId: undefined })];
    await expect(remove(film(), "block-and-search")).resolves.toEqual({ ok: false, message: unsearched });
    queues.sonarr = [episode(11, 1, 2, { episodeId: undefined })];
    await expect(remove(pack, "block-and-search")).resolves.toEqual({ ok: false, message: unsearched });
    expect(sent.filter((s) => s.call.includes("command"))).toEqual([]);
  });
});

describe("start now", () => {
  const waiting = { serviceId: "radarr", queueId: 3, shown: shownFilm(3) };
  beforeEach(() => { queues.radarr = [movie(3, { downloadId: undefined, status: "delay" })]; });

  it("grabs the waiting record", async () => {
    await expect(grabNow(waiting)).resolves.toEqual({ ok: true, message: "Starting it now." });
    expect(sent).toEqual([{ call: "POST radarr.lan /api/v3/queue/grab/3", body: undefined }]);
  });

  it("does nothing once it has started", async () => {
    queues.radarr = [movie(3)];
    await expect(grabNow({ ...waiting, downloadId: "film-3" })).resolves.toMatchObject({ ok: false, message: "It isn’t waiting to start any more." });
    expect(sent).toEqual([]);
  });

  it("says when it couldn't be started", async () => {
    as("user");
    failing = (call) => call.startsWith("POST");
    await expect(grabNow(waiting)).resolves.toEqual({ ok: false, message: "It couldn’t be started. Please try again." });
  });
});
