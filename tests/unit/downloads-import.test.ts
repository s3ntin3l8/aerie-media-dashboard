// Import by hand, run for real against a stubbed fetch: what Radarr/Sonarr are sent, that the file
// paths are theirs and never the browser's, and who may do it.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "u1" } })) }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(),
  getServiceSecret: vi.fn(),
  getServiceCredentials: vi.fn(),
}));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn(async () => () => true) }));
vi.mock("@/lib/media/title", () => ({ bustTitle: vi.fn() }));

import { auth } from "@/auth";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { getSessionUser } from "@/lib/session";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import { getServiceConfigs, getServiceCredentials, getServiceSecret } from "@/lib/integrations/registry";
import { bustCache } from "@/lib/integrations/clients/cache";
import { importDownload } from "@/app/(portal)/downloads/actions";
import { GET as filesRoute } from "@/app/api/downloads/import/route";
import { GET as titlesRoute } from "@/app/api/downloads/import/titles/route";
import { GET as episodesRoute } from "@/app/api/downloads/import/episodes/route";
import { GET as commandRoute } from "@/app/api/downloads/command/route";
import { forgetImported, IMPORTED_FOR_MS } from "@/lib/media/importedRecords";
import { clearDownloads, getDownloads } from "@/lib/media/downloads";
import type { ImportChoice } from "@/lib/media/importTypes";

const as = (role: "admin" | "user", downloads: "none" | "read" | "write" = "write") =>
  vi.mocked(getSessionUser).mockResolvedValue({
    id: "u1",
    name: "Ada",
    role,
    groups: [],
    levels: role === "admin" ? ADMIN_LEVELS : { ...NO_LEVELS, downloads },
  } as never);

const blocked = { status: "completed", trackedDownloadState: "importBlocked", trackedDownloadStatus: "warning", size: 100, sizeleft: 0 };
const filmRecord = { ...blocked, id: 1, downloadId: "film", title: "Film.2025-DEMO", movieId: 5, movie: { title: "Film", tmdbId: 900 }, statusMessages: [{ messages: ["Unable to parse file"] }] };
const showRecord = { ...blocked, id: 2, downloadId: "show", title: "Show.S02-DEMO", seriesId: 7, seasonNumber: 2, episode: { seasonNumber: 2, episodeNumber: 3 }, series: { title: "Show", tvdbId: 79 } };

const quality = { quality: { id: 3, name: "WEBDL-1080p" }, revision: { version: 1 } };
const file = (over: object) => ({
  folderName: "Folder",
  size: 10,
  quality,
  languages: [{ id: 1, name: "English" }],
  releaseGroup: "DEMO",
  indexerFlags: 1,
  rejections: [],
  ...over,
});
const filmFile = file({ path: "/secret/dl/Film.mkv", relativePath: "Film.mkv", movie: { id: 5, tmdbId: 900, title: "Film", year: 2025 }, rejections: [{ reason: "See http://radarr.lan/x" }] });
const doubleFile = file({
  path: "/secret/dl/Show.S02E03E04.mkv",
  relativePath: "Show.S02E03E04.mkv",
  series: { id: 7, tvdbId: 79, title: "Show", seasons: [{ seasonNumber: 2 }, { seasonNumber: 1 }] },
  episodes: [{ id: 203, seasonNumber: 2, episodeNumber: 3 }, { id: 204, seasonNumber: 2, episodeNumber: 4 }],
  releaseType: "multiEpisode",
});

let queues: Record<string, object[]>;
let files: Record<string, object[]>;
let commandStatus: { name: string; status: string; message?: string };
let failing: (call: string) => boolean;
let history: { id: number; eventType: string; downloadId: string; episodeId?: number }[];
/** What the command writes to the history. */
let importing: typeof history;
let sent: { call: string; body: { files: Record<string, unknown>[] } }[];

const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
  const u = new URL(url);
  const service = u.hostname.split(".")[0];
  const call = `${init.method} ${service} ${u.pathname}`;
  if (failing(call)) return new Response(JSON.stringify({ message: "boom at http://radarr.lan" }), { status: 500 });
  if (init.method !== "GET") {
    sent.push({ call, body: JSON.parse(init.body as string) });
    history.push(...importing);
    return Response.json({ id: 42, name: "ManualImport" });
  }
  const path = u.pathname;
  if (path === "/api/v3/history/movie" || path === "/api/v3/history/series") return Response.json(history);
  if (path === "/api/v3/queue") return Response.json({ records: queues[service], totalRecords: queues[service].length });
  if (path === "/api/v3/manualimport") return Response.json(files[service]);
  if (path === "/api/v3/command/42") return Response.json(commandStatus);
  if (path === "/api/v3/movie") {
    const all = [{ id: 5, tmdbId: 900, title: "Film", year: 2025 }, { id: 6, tmdbId: 901, title: "Other Film", year: 2020 }];
    const id = u.searchParams.get("tmdbId");
    return Response.json(id ? all.filter((m) => m.tmdbId === Number(id)) : all);
  }
  if (path === "/api/v3/series") {
    const all = [{ id: 7, tvdbId: 79, title: "Show", seasons: [{ seasonNumber: 2 }] }, { id: 8, tvdbId: 80, title: "Elsewhere" }];
    const id = u.searchParams.get("tvdbId");
    return Response.json(id ? all.filter((s) => s.tvdbId === Number(id)) : all);
  }
  if (path === "/api/v3/episode") {
    const series = Number(u.searchParams.get("seriesId"));
    const season = Number(u.searchParams.get("seasonNumber"));
    return Response.json([2, 1, 3, 4].map((n) => ({ id: series * 100 + season * 10 + n, seasonNumber: season, episodeNumber: n, title: `E${n}`, hasFile: n === 1 })));
  }
  return new Response(null, { status: 404 });
});

const filmTarget = { serviceId: "radarr", downloadId: "film", queueId: 1, shown: { title: "Film", release: "Film.2025-DEMO" } };
const showTarget = { serviceId: "sonarr", queueId: 2, shown: { title: "Show", release: "Show.S02-DEMO" } };
const movieChoice = (tmdbId = 900, over: Partial<ImportChoice> = {}): ImportChoice => ({ index: 0, path: "Film.mkv", match: { kind: "movie", tmdbId }, ...over });
const get = (route: (req: NextRequest) => Promise<Response>, query: string) => route(new NextRequest(`http://aerie.test/x?${query}`));

beforeAll(async () => { await ensureDb(); });
beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  bustCache("importtitles:radarr");
  bustCache("importtitles:sonarr");
  as("admin");
  queues = { radarr: [filmRecord], sonarr: [showRecord] };
  files = { radarr: [filmFile], sonarr: [doubleFile] };
  commandStatus = { name: "ManualImport", status: "completed" };
  failing = () => false;
  sent = [];
  history = [];
  importing = [];
  forgetImported();
  clearDownloads();
  vi.mocked(getServiceAccess).mockResolvedValue((() => true) as never);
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

describe("listing the files", () => {
  it("shows relative paths, the guess and warnings without addresses", async () => {
    const res = await get(filesRoute, "service=radarr&downloadId=film");
    const text = await res.text();
    expect(text).not.toContain("/secret");
    expect(text).not.toContain("radarr.lan");
    expect(JSON.parse(text).files).toEqual([
      { index: 0, path: "Film.mkv", sizeBytes: 10, match: { kind: "movie", tmdbId: 900, title: "Film", year: 2025 }, quality: "WEBDL-1080p", languages: ["English"], warnings: ["See [url]"] },
    ]);
  });

  it("finds a series download by a queue record, with its episodes and seasons", async () => {
    as("user");
    const { files: [first] } = await (await get(filesRoute, "service=sonarr&queueId=2")).json();
    expect(first.match).toEqual({ kind: "series", tvdbId: 79, title: "Show", season: 2, episodes: [3, 4] });
    expect(first.series.seasons).toEqual([1, 2]);
  });

  it("keeps a hidden service's name in a warning from someone who may not see it", async () => {
    as("user");
    vi.mocked(getServiceAccess).mockResolvedValue((() => false) as never);
    files.radarr = [file({ path: "/x/a.mkv", rejections: [{ reason: "Radarr says no" }] })];
    const { files: [first] } = await (await get(filesRoute, "service=radarr&queueId=1")).json();
    expect(first.warnings).toEqual(["Needs a look by an admin"]);
    expect(first).toMatchObject({ path: "a.mkv", match: null });
  });

  it("cuts folders out of a warning for someone who isn't an admin", async () => {
    files.radarr = [file({ path: "/x/a.mkv", rejections: [{ reason: "Not found: /secret/dl/Night Tram (2025)/a.mkv" }, { reason: "Locked: C:\\media\\b.mkv" }] })];
    const warnings = async () => (await (await get(filesRoute, "service=radarr&queueId=1")).json()).files[0].warnings;
    expect(await warnings()).toContain("Not found: /secret/dl/Night Tram (2025)/a.mkv");
    as("user");
    expect(await warnings()).toEqual(["Not found: …/a.mkv", "Locked: …/b.mkv"]);
  });

  it("is not there for a download that isn't waiting", async () => {
    queues.radarr = [{ ...filmRecord, trackedDownloadState: "downloading", status: "downloading" }];
    expect((await get(filesRoute, "service=radarr&downloadId=film")).status).toBe(404);
    expect((await get(filesRoute, "service=radarr&downloadId=other")).status).toBe(404);
    expect((await get(filesRoute, "service=lidarr&downloadId=film")).status).toBe(400);
  });

  it("tells only an admin why it couldn't be read", async () => {
    failing = (call) => call.includes("manualimport");
    const admin = await get(filesRoute, "service=radarr&downloadId=film");
    expect(admin.status).toBe(502);
    expect((await admin.json()).message).toBeTruthy();
    as("user");
    expect(await (await get(filesRoute, "service=radarr&downloadId=film")).json()).toEqual({ error: "unavailable" });
  });
});

describe("importing", () => {
  it("sends a movie file with Radarr's own path", async () => {
    await expect(importDownload(filmTarget, [movieChoice()])).resolves.toEqual({ ok: true, message: "Importing…", service: "radarr", commandId: 42 });
    expect(sent).toEqual([
      {
        call: "POST radarr /api/v3/command",
        body: {
          name: "ManualImport",
          importMode: "auto",
          files: [{ path: "/secret/dl/Film.mkv", folderName: "Folder", quality, languages: [{ id: 1, name: "English" }], releaseGroup: "DEMO", indexerFlags: 1, downloadId: "film", movieId: 5 }],
        },
      },
    ]);
    const log = await db.select().from(schema.actionLog);
    expect(log.map((r) => [r.action, r.target, r.ok])).toEqual([["Import by hand", "Film.2025-DEMO", true]]);
  });

  it("sends one file with two episodes, for someone who isn't an admin", async () => {
    as("user");
    const choice: ImportChoice = { index: 0, path: "Show.S02E03E04.mkv", match: { kind: "series", tvdbId: 79, season: 2, episodes: [3, 4] } };
    await expect(importDownload(showTarget, [choice])).resolves.toMatchObject({ ok: true });
    expect(sent[0].body.files[0]).toMatchObject({ path: "/secret/dl/Show.S02E03E04.mkv", downloadId: "show", seriesId: 7, episodeIds: [723, 724], releaseType: "multiEpisode" });
    expect(sent[0].body.files[0]).not.toHaveProperty("movieId");
  });

  it("sends the corrected match, looked up again", async () => {
    await importDownload(filmTarget, [movieChoice(901)]);
    expect(sent[0].body.files[0].movieId).toBe(6);
    await importDownload(showTarget, [{ index: 0, path: "Show.S02E03E04.mkv", match: { kind: "series", tvdbId: 80, season: 1, episodes: [2] } }]);
    expect(sent[1].body.files[0]).toMatchObject({ seriesId: 8, episodeIds: [812], releaseType: "singleEpisode" });
  });

  it("refuses when the list has changed since it was shown", async () => {
    files.radarr = [file({ path: "/secret/dl/Aaa.mkv", relativePath: "Aaa.mkv" }), filmFile];
    await expect(importDownload(filmTarget, [movieChoice()])).resolves.toMatchObject({ ok: false, changed: true });
    expect(sent).toEqual([]);
  });

  it("never passes on a path from the browser", async () => {
    await expect(importDownload(filmTarget, [movieChoice(900, { path: "/etc/passwd" })])).resolves.toMatchObject({ ok: false, changed: true });
    await expect(importDownload(filmTarget, [movieChoice(900, { index: 4 })])).resolves.toMatchObject({ ok: false, changed: true });
    expect(sent).toEqual([]);
  });

  it.each([
    ["nothing", []],
    ["a series match for a movie", [{ index: 0, path: "Film.mkv", match: { kind: "series", tvdbId: 1, season: 1, episodes: [1] } }]],
    ["the same file twice", [movieChoice(), movieChoice()]],
    ["no match", [{ index: 0, path: "Film.mkv" }]],
  ])("refuses %s", async (_, choices) => {
    await expect(importDownload(filmTarget, choices as never)).resolves.toMatchObject({ ok: false });
    expect(sent).toEqual([]);
  });

  it("says when a chosen title has gone", async () => {
    await expect(importDownload(filmTarget, [movieChoice(999)])).resolves.toEqual({ ok: false, message: "This title is no longer in the library.", changed: false });
  });

  it("shows an admin why the command failed, and others plain words", async () => {
    failing = (call) => call.startsWith("POST");
    const admin = await importDownload(filmTarget, [movieChoice()]);
    expect(admin.ok).toBe(false);
    expect(admin.message).toMatch(/^It couldn’t be imported\. /);
    expect(admin.message).not.toContain("radarr.lan");
    as("user");
    await expect(importDownload(filmTarget, [movieChoice()])).resolves.toEqual({ ok: false, message: "It couldn’t be imported. Please try again." });
  });

  it("is refused for someone who only reads downloads", async () => {
    as("user", "read");
    await expect(importDownload(filmTarget, [movieChoice()])).resolves.toEqual({ ok: false, message: "You may not change downloads." });
    for (const res of [
      await get(filesRoute, "service=radarr&downloadId=film"),
      await get(titlesRoute, "service=radarr&q=film"),
      await get(episodesRoute, "tvdbId=79&season=2"),
      await get(commandRoute, "service=radarr&id=42"),
    ]) expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("needs a sign-in", async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as never);
    expect((await get(filesRoute, "service=radarr&downloadId=film")).status).toBe(401);
  });
});

describe("following the command", () => {
  const start = () => importDownload(filmTarget, [movieChoice()]);
  const status = async () => (await get(commandRoute, "service=radarr&id=42")).json();

  it("says when it is done and the download has left", async () => {
    await start();
    queues.radarr = [];
    await expect(status()).resolves.toEqual({ status: "completed", stuck: false });
  });

  it("says when it is still stuck", async () => {
    await start();
    await expect(status()).resolves.toEqual({ status: "completed", stuck: true });
  });

  const event = (id: number, downloadId: string, episodeId?: number) => ({ id, eventType: "downloadFolderImported", downloadId, episodeId });
  const stuckItems = async () => {
    clearDownloads();
    return (await getDownloads()).items.filter((i) => i.state === "attention");
  };

  it("believes the history over an old queue record, and takes it out of Stuck for a while", async () => {
    importing = [event(10, "FILM")];
    await start();
    await expect(status()).resolves.toEqual({ status: "completed", stuck: false });
    expect((await stuckItems()).map((i) => i.serviceId)).toEqual(["sonarr"]);
    // Still unrefreshed much later: the queue is believed again.
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + IMPORTED_FOR_MS);
    expect(await stuckItems()).toHaveLength(2);
  });

  it("doesn't count an import event from before the command", async () => {
    history = [event(9, "film")];
    await start();
    await expect(status()).resolves.toEqual({ status: "completed", stuck: true });
  });

  it("leaves a movie stuck and importable when only some of its files were chosen", async () => {
    files.radarr = [filmFile, file({ path: "/secret/dl/Part2.mkv", relativePath: "Part2.mkv" })];
    importing = [event(10, "film")];
    await start();
    await expect(status()).resolves.toEqual({ status: "completed", stuck: true });
    expect((await stuckItems()).find((i) => i.serviceId === "radarr")).toMatchObject({ importable: true });
  });

  it("counts no event when the history wasn't read before the command", async () => {
    history = [event(9, "film")];
    let reads = 0;
    failing = (call) => call.includes("/history/") && reads++ === 0;
    await start();
    await expect(status()).resolves.toEqual({ status: "completed" });
    expect(await stuckItems()).toHaveLength(2);
  });

  it("counts an imported record with a warning as done", async () => {
    await start();
    queues.radarr = [{ ...filmRecord, trackedDownloadState: "imported" }];
    await expect(status()).resolves.toEqual({ status: "completed", stuck: false });
  });

  describe("of a season pack", () => {
    const record = (n: number) => ({ ...showRecord, id: n, episodeId: 720 + n, episode: { id: 720 + n, seasonNumber: 2, episodeNumber: n } });
    const episodeFile = (n: number) => file({ path: `/secret/dl/E${n}.mkv`, relativePath: `E${n}.mkv` });
    const choice = (index: number, n: number): ImportChoice => ({ index, path: `E${n}.mkv`, match: { kind: "series", tvdbId: 79, season: 2, episodes: [n] } });
    const run = async (choices: ImportChoice[]) => {
      await importDownload({ ...showTarget, queueId: 1 }, choices);
      return (await get(commandRoute, "service=sonarr&id=42")).json();
    };
    beforeEach(() => {
      queues = { radarr: [], sonarr: [record(1), record(2)] };
      files.sonarr = [episodeFile(1), episodeFile(2)];
    });

    it("leaves what wasn't chosen stuck and importable", async () => {
      importing = [event(10, "show", 721)];
      await expect(run([choice(0, 1)])).resolves.toEqual({ status: "completed", stuck: false });
      const [left] = await stuckItems();
      expect(left).toMatchObject({ queueIds: [1, 2], importable: true, state: "attention" });
      expect((await get(filesRoute, "service=sonarr&queueId=2")).status).toBe(200);
    });

    it("is still stuck when a chosen episode didn't arrive", async () => {
      importing = [event(10, "show", 721)];
      await expect(run([choice(0, 1), choice(1, 2)])).resolves.toEqual({ status: "completed", stuck: true });
    });

    it("leaves Stuck when every file arrived", async () => {
      importing = [event(10, "show", 721), event(11, "show", 722)];
      await expect(run([choice(0, 1), choice(1, 2)])).resolves.toEqual({ status: "completed", stuck: false });
      expect(await stuckItems()).toEqual([]);
    });
  });

  it("doesn't call it stuck when the history can't be read", async () => {
    failing = (call) => call.includes("/history/");
    await expect(start()).resolves.toMatchObject({ ok: true });
    await expect(status()).resolves.toEqual({ status: "completed" });
    expect(await stuckItems()).toHaveLength(2);
  });

  it("gives a failure's reason to admins only", async () => {
    await start();
    commandStatus = { name: "ManualImport", status: "failed", message: "Disk full at http://radarr.lan" };
    await expect(status()).resolves.toEqual({ status: "failed", message: "Disk full at [url]" });
    as("user");
    await expect(status()).resolves.toEqual({ status: "failed" });
  });

  it("only reads imports Aerie started", async () => {
    await start();
    expect((await get(commandRoute, "service=radarr&id=7")).status).toBe(404);
    expect((await get(commandRoute, "service=sonarr&id=41")).status).toBe(404);
    expect((await get(commandRoute, "service=radarr&id=x")).status).toBe(400);
    commandStatus = { name: "RssSync", status: "completed" };
    expect((await get(commandRoute, "service=radarr&id=42")).status).toBe(404);
    failing = (call) => call.includes("command");
    expect((await get(commandRoute, "service=radarr&id=42")).status).toBe(502);
  });
});

describe("looking for another match", () => {
  it("searches movies and series that are there", async () => {
    await expect((await get(titlesRoute, "service=radarr&q=film")).json()).resolves.toEqual({
      titles: [{ tmdbId: 900, title: "Film", year: 2025 }, { tmdbId: 901, title: "Other Film", year: 2020 }],
    });
    await expect((await get(titlesRoute, "service=sonarr&q=SHOW")).json()).resolves.toEqual({ titles: [{ tvdbId: 79, title: "Show", seasons: [2] }] });
    await expect((await get(titlesRoute, "service=sonarr&q=%20")).json()).resolves.toEqual({ titles: [] });
    expect((await get(titlesRoute, "service=nzbget&q=a")).status).toBe(400);
  });

  it("lists a season's episodes in order", async () => {
    const { episodes } = await (await get(episodesRoute, "tvdbId=79&season=2")).json();
    expect(episodes.map((e: { number: number }) => e.number)).toEqual([1, 2, 3, 4]);
    expect((await get(episodesRoute, "tvdbId=5&season=2")).status).toBe(404);
    expect((await get(episodesRoute, "tvdbId=x&season=2")).status).toBe(400);
    failing = () => true;
    expect((await get(episodesRoute, "tvdbId=79&season=2")).status).toBe(502);
    expect((await get(titlesRoute, "service=radarr&q=a")).status).toBe(502);
  });
});

it("marks only a blocked or pending download as importable", async () => {
  const { toItems } = await import("@/lib/media/downloads");
  const of = (over: object) => toItems("radarr", [{ ...filmRecord, ...over }])[0].importable;
  expect(of({})).toBe(true);
  expect(of({ trackedDownloadState: "importPending" })).toBe(true);
  expect(of({ trackedDownloadState: "downloading" })).toBeUndefined();
  expect(of({ trackedDownloadState: "importPending", trackedDownloadStatus: "ok" })).toBeUndefined();
  expect(of({ downloadId: undefined })).toBeUndefined();
});
