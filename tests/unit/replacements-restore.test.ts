// Bringing an old version back from the recycle bin: the real action, route and job against a
// stubbed fetch and a real database.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: {} })) }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn(async () => () => true) }));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(async () => ["radarr", "sonarr"].map((id) => ({ id, name: id, cat: "automation", host: `${id}.lan`, active: true }))),
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `http://${id}.lan`, apiKey: "secret-key", insecureTls: false })),
  getServiceSecret: vi.fn(async () => "secret-key"),
  getDeploymentSetting: vi.fn(async () => null),
}));

import { allowReplacementUpgrades, restoreReplaced, retryReplacementImport, startReplacement } from "@/app/(portal)/library/actions";
import { GET } from "@/app/api/library/replacements/route";
import { getSessionUser } from "@/lib/session";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { replacementsJob } from "@/lib/background/replacements";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { searchReleases } from "@/lib/media/releases";
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import type { ReplacementList } from "@/lib/media/replacementTypes";
import { isOldName } from "@/lib/media/replacements/bin";
import { file, GiB, makeWorld, NOT_BETTER } from "./replacementsWorld";

const MIN = 60_000;
const BIN = "/srv/.recycle";
const MOVIE: MonitorTarget = { kind: "movie", tmdbId: 100 };
const SEASON: MonitorTarget = { kind: "series", tvdbId: 900, season: 2 };
const FILM = { id: 7, tmdbId: 100 };
const HARBOUR = { id: 5, tvdbId: 900 };

let t: ReturnType<typeof makeWorld>;
let user: { id: string; name: string; role: "admin" | "user"; groups: never[]; levels: SectionLevels };
let warned: string[];

const signIn = (role: "admin" | "user" = "admin", levels: Partial<SectionLevels> = ADMIN_LEVELS) => {
  user = { id: "u1", name: "Bo", role, groups: [], levels: { ...NO_LEVELS, ...levels } };
  vi.mocked(getSessionUser).mockResolvedValue(user as never);
};

const rows = () => db.select().from(schema.replacements);
const row = async (i = 0) => (await rows())[i];
const sent = (path: string) => t.world.sent.filter((s) => s.path === path);
const imports = () => sent("/api/v3/command").length;
const list = async (query = "?kind=movie&id=100") =>
  (await (await GET(new NextRequest(`http://app/api/library/replacements${query}`))).json()) as ReplacementList;
const offered = async (query?: string) => (await list(query)).items.filter((i) => i.may.restore);

const run = async (after = MIN) => {
  vi.setSystemTime(Date.now() + after);
  (globalThis as { __aerieReplacements?: { busy: Set<number> } }).__aerieReplacements?.busy.clear();
  clearTtlCache();
  await replacementsJob.run(new AbortController().signal);
};

const inBin = (path: string, sizeBytes: number, more: Record<string, unknown> = { movie: FILM }) => {
  const item = { path: `${BIN}/${path}`, size: sizeBytes, rejections: [{ reason: NOT_BETTER }], ...more };
  t.world.binFiles.push(item);
  return item;
};

async function start(target: MonitorTarget = MOVIE, confirmNoBin?: boolean) {
  t.world.releases = [target.kind === "movie" ? t.movieRelease() : t.packRelease()];
  const found = await searchReleases(user as never, target);
  if (found.status !== "done") throw new Error(found.status);
  return startReplacement({ searchId: found.searchId, index: 0, confirmNoBin });
}

/** A movie replaced, the old file in the recycle bin as `name`. */
async function replaced(name = "Film (2020)/Old.1.mkv", put = () => void inBin(name, 60 * GiB)) {
  await start();
  await run();
  t.importMovie();
  put();
  await run();
  expect((await row()).state).toBe("done");
  t.world.sent = [];
}

/** What Radarr does with the command: the file moves in, the one there moves out. */
function broughtIn(id: number, sizeBytes: number, outName: string, outSize: number) {
  t.world.movie.movieFile = file(id, { size: sizeBytes });
  t.world.binFiles = t.world.binFiles.filter((f) => f.size !== sizeBytes);
  inBin(`Film (2020)/${outName}`, outSize);
  t.world.history.push({ id: t.world.history.length + 1, eventType: "downloadFolderImported", data: {} });
  t.world.command = "completed";
}

beforeAll(async () => {
  await ensureDb();
  await db.insert(schema.users).values({ id: "u1", name: "Bo Jones", email: "bo@example.com", role: "user", createdAt: new Date() } as never).onConflictDoNothing();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-15T10:00:00Z").getTime());
  t = makeWorld();
  vi.stubGlobal("fetch", t.fetchMock);
  warned = [];
  vi.spyOn(console, "warn").mockImplementation((message) => void warned.push(String(message)));
  signIn();
  clearTtlCache();
  await db.delete(schema.replacements);
  await db.delete(schema.actionLog);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("finding the old file", () => {
  it("knows the names the recycle bin gives", () => {
    expect(isOldName("Film.mkv", "Film.mkv")).toBe(true);
    expect(isOldName("Film_2.mkv", "Film.mkv")).toBe(true);
    expect(isOldName("Film_x.mkv", "Film.mkv")).toBe(false);
    expect(isOldName("Film_2.mp4", "Film.mkv")).toBe(false);
    expect(isOldName("Film.2020.mkv", "Film.mkv")).toBe(false);
  });

  it.each(["Old.1.mkv", "Old.1_2.mkv"])("finds %s by name and exact size, and offers it", async (name) => {
    await replaced(`Film (2020)/${name}`);
    expect((await row()).oldFiles[0]).toMatchObject({ binPath: `${BIN}/Film (2020)/${name}`, binRoot: BIN });
    expect(await offered()).toHaveLength(1);
  });

  it.each([
    ["another size", () => void inBin("Film (2020)/Old.1.mkv", 59 * GiB)],
    ["two that fit", () => void [inBin("Film (2020)/Old.1.mkv", 60 * GiB), inBin("Film (2020)/Old.1_2.mkv", 60 * GiB)]],
    ["one of another title", () => void inBin("Film (2020)/Old.1.mkv", 60 * GiB, { movie: { id: 8, tmdbId: 101 } })],
    ["one outside the title's folder that nobody can tell", () => void inBin("Elsewhere/Old.1.mkv", 60 * GiB, {})],
  ])("offers nothing for %s, and the state stays done", async (_name, put) => {
    await replaced("", put);
    expect((await row()).oldFiles[0].binPath).toBeUndefined();
    expect(await offered()).toEqual([]);
    expect((await row()).state).toBe("done");
  });

  it("looks in the whole bin when the title's folder holds nothing, for a few minutes", async () => {
    await replaced("", () => {});
    inBin("Old.1.mkv", 60 * GiB);
    await run();
    expect(await offered()).toHaveLength(1);
    t.fetchMock.mockClear();
    await run(10 * MIN);
    expect(t.fetchMock.mock.calls.filter(([url]) => String(url).includes("manualimport"))).toEqual([]);
  });

  it("gets on with it when the bin can't be listed, without logging its path", async () => {
    await replaced("", () => void (t.world.override = (path) => (path === "/api/v3/manualimport" ? Response.json({ message: `no ${BIN}` }, { status: 500 }) : undefined)));
    expect((await row()).state).toBe("done");
    expect(warned.join("\n")).toContain("wasn't listed (HTTP 500)");
    expect(warned.join("\n")).not.toContain("recycle/");
  });

  it.each(["/srv/films", "/srv"])("doesn't use a recycle bin that holds the title's folder (%s)", async (bin) => {
    t.world.bin = bin;
    await start();
    await run();
    t.importMovie();
    t.world.binFiles.push({ path: `${bin}/Film (2020)/Old.1.mkv`, size: 60 * GiB, movie: FILM });
    await run();
    expect((await row()).oldFiles[0].binPath).toBeUndefined();
  });

  it("doesn't look without a recycle bin, or with one inside the title's folder", async () => {
    t.world.bin = "";
    await start(MOVIE, true);
    await run();
    t.importMovie();
    inBin("Film (2020)/Old.1.mkv", 60 * GiB);
    await run();
    expect(await offered()).toEqual([]);
    t.world.bin = "/srv/films/Film (2020)/.recycle";
    await db.update(schema.replacements).set({ recycleBin: true });
    await run();
    expect((await row()).oldFiles[0].binPath).toBeUndefined();
  });
});

describe("bringing a movie back", () => {
  it("swaps the two, and back again", async () => {
    await replaced();
    const first = (await row()).id;
    expect(await restoreReplaced(first)).toEqual({ ok: true, message: "The old version is being brought back." });
    expect(sent("/api/v3/command")[0].body).toEqual({
      name: "ManualImport",
      importMode: "move",
      files: [expect.objectContaining({ path: `${BIN}/Film (2020)/Old.1.mkv`, movieId: 7 })],
    });
    expect(JSON.stringify(sent("/api/v3/command")[0].body)).not.toContain("downloadId");
    expect(await row(1)).toMatchObject({ source: "restore", restoreOf: first, state: "importing", importCommandId: 99, keep: true, oldFiles: [{ fileId: 2, name: "Old.2.mkv" }] });
    expect((await list()).items).toMatchObject([{ source: "restore", state: "importing", newText: expect.stringContaining("Dolby Vision") }]);
    expect(await restoreReplaced(first)).toMatchObject({ ok: false });

    await run();
    expect((await row(1)).state).toBe("importing");
    broughtIn(3, 60 * GiB, "Old.2.mkv", 30 * GiB);
    await run();
    expect(await row(1)).toMatchObject({ state: "done", keep: true, newFiles: [{ fileId: 3 }], oldFiles: [{ binPath: `${BIN}/Film (2020)/Old.2.mkv` }] });
    expect(t.world.movie.monitored).toBe(false);
    expect((await list()).items).toHaveLength(1);
    expect(await offered()).toHaveLength(1);

    expect(await restoreReplaced((await row(1)).id)).toMatchObject({ ok: true });
    broughtIn(4, 30 * GiB, "Old.3.mkv", 60 * GiB);
    await run();
    expect(await row(2)).toMatchObject({ state: "done", restoreOf: (await row(1)).id });
    expect(imports()).toBe(2);

    expect(await allowReplacementUpgrades((await row(2)).id)).toMatchObject({ ok: true });
    expect(t.world.movie.monitored).toBe(true);
  });

  it("never shows or records a path", async () => {
    await replaced();
    t.world.override = (path, method) => (path === "/api/v3/command" && method === "POST" ? Response.json({ message: `locked: ${BIN}/x` }, { status: 409 }) : undefined);
    const result = await restoreReplaced((await row()).id);
    expect(result).toMatchObject({ ok: false });
    const everything = JSON.stringify([result, await list(), await db.select().from(schema.actionLog), warned, (await rows()).map((r) => r.reason)]);
    expect(everything).not.toMatch(/recycle\/|\.recycle|binPath|binRoot|\/srv/);
  });

  it("puts nothing on when the import is refused, and offers it again", async () => {
    await replaced();
    t.world.override = (path, method) => (path === "/api/v3/command" && method === "POST" ? new Response(null, { status: 400 }) : undefined);
    expect(await restoreReplaced((await row()).id)).toMatchObject({ ok: false, message: expect.stringContaining("as it was") });
    expect(await row(1)).toMatchObject({ state: "failed", keep: false });
    expect(t.world.movie.monitored).toBe(false);
    expect(await offered()).toHaveLength(1);
  });

  it("doesn't send without monitoring turned off", async () => {
    await replaced();
    t.world.override = (path) => (path === "/api/v3/movie/editor" ? new Response(null, { status: 500 }) : undefined);
    expect(await restoreReplaced((await row()).id)).toMatchObject({ ok: false, message: expect.stringContaining("Monitoring couldn’t be turned off") });
    expect(imports()).toBe(0);
    expect((await row(1)).state).toBe("failed");
  });

  it("says that nothing changed when the command ran and did nothing, once", async () => {
    await replaced();
    await restoreReplaced((await row()).id);
    t.world.command = "completed";
    await run();
    expect(await row(1)).toMatchObject({ state: "attention", reason: expect.stringContaining("old version is still in the recycle bin") });
    expect((await list()).items.map((i) => [i.source, i.may.restore, i.may.retryImport])).toEqual([
      ["restore", false, false],
      ["release", true, false],
    ]);
    expect(await retryReplacementImport((await row(1)).id)).toMatchObject({ ok: false });
    await run();
    expect(imports()).toBe(1);
  });

  it("says where the files are when the movie is left without one", async () => {
    await replaced();
    await restoreReplaced((await row()).id);
    t.world.movie.movieFile = undefined;
    t.world.command = "failed";
    await run();
    expect(await row(1)).toMatchObject({ state: "attention", reason: expect.stringMatching(/recycle bin and has to be restored: Old\.2\.mkv, Old\.1\.mkv$/) });
  });

  it("keeps watching after no clear answer, and never sends twice", async () => {
    await replaced();
    t.world.override = (path, method) => (path === "/api/v3/command" && method === "POST" ? new Response(null, { status: 502 }) : undefined);
    expect(await restoreReplaced((await row()).id)).toMatchObject({ ok: false, message: expect.stringContaining("keeps watching") });
    await run();
    expect((await row(1)).state).toBe("importing");
    broughtIn(3, 60 * GiB, "Old.2.mkv", 30 * GiB);
    await run();
    expect((await row(1)).state).toBe("done");
    expect(imports()).toBe(1);
  });

  it("gives up a row that was never sent, after a restart, and leaves monitoring as it was", async () => {
    await replaced();
    await restoreReplaced((await row()).id);
    await db.update(schema.replacements).set({ importSentAt: null, state: "importing" });
    t.world.sent = [];
    await run();
    expect((await rows()).some((r) => r.source === "restore" && r.state === "failed")).toBe(true);
    expect(imports()).toBe(0);
    expect(t.world.movie.monitored).toBe(false);
  });

  it("refuses once the bin was emptied, and the button goes", async () => {
    await replaced();
    t.world.binFiles = [];
    expect(await restoreReplaced((await row()).id)).toEqual({ ok: false, message: "The old version isn’t in the recycle bin any more." });
    expect((await list()).items[0]).toMatchObject({ oldFile: "gone", may: { restore: false } });
    await run();
    expect(await offered()).toEqual([]);
    expect(t.world.sent).toEqual([]);
  });

  it.each([
    ["the file here has changed", () => (t.world.movie.movieFile = file(40)), "has changed since"],
    ["there is no recycle bin now", () => (t.world.bin = ""), "no recycle bin now"],
    ["the setting can't be read", () => (t.world.bin = null), "couldn’t be read"],
    ["the bin is another folder now", () => (t.world.bin = "/srv/other"), "setting has changed"],
    ["the listed file is another title's", () => (t.world.binFiles[0].movie = { id: 8, tmdbId: 101 }), "another title"],
    ["Radarr objects for another reason", () => (t.world.binFiles[0].rejections = [{ reason: "Sample" }]), "wasn’t brought back: Sample"],
    ["its objection names a folder", () => (t.world.binFiles[0].rejections = [{ reason: `No space in ${BIN}` }]), "can’t be imported"],
    ["the bin can't be listed", () => (t.world.override = (path) => (path === "/api/v3/manualimport" ? new Response(null, { status: 500 }) : undefined)), "couldn’t be read"],
    ["the title is gone", () => (t.world.movie.tmdbId = 1), "no longer in the library"],
  ])("refuses when %s", async (_name, change, message) => {
    await replaced();
    change();
    const id = (await row()).id;
    expect(await restoreReplaced(id)).toMatchObject({ ok: false, message: expect.stringContaining(message) });
    expect(t.world.sent).toEqual([]);
    expect(await rows()).toHaveLength(1);
    expect((await row()).oldFiles[0].binPath).toBeDefined();
  });

  it("imports by its own ids a file Radarr can't tell", async () => {
    await replaced();
    delete t.world.binFiles[0].movie;
    t.world.binFiles[0].rejections = [{ reason: "Unknown Movie" }];
    expect(await restoreReplaced((await row()).id)).toMatchObject({ ok: true });
    expect(sent("/api/v3/command")[0].body.files).toMatchObject([{ movieId: 7 }]);
  });

  it("counts an import they noted an earlier grab's download on", async () => {
    await replaced();
    await restoreReplaced((await row()).id);
    broughtIn(3, 60 * GiB, "Old.2.mkv", 30 * GiB);
    t.world.history.at(-1)!.downloadId = "DL1";
    await run();
    expect((await row(1)).state).toBe("done");
  });

  it("waits for the details of the file, within limits", async () => {
    await replaced();
    await restoreReplaced((await row()).id);
    broughtIn(3, 60 * GiB, "Old.2.mkv", 30 * GiB);
    t.world.movie.movieFile!.mediaInfo = undefined as never;
    await run();
    expect((await row(1)).state).toBe("importing");
    await run(20 * MIN);
    expect(await row(1)).toMatchObject({ state: "attention", reason: "The details of the file can't be read", newFiles: [{ fileId: 3 }] });
  });

  it("asks a person about files that are neither the old nor the new ones", async () => {
    await replaced();
    await restoreReplaced((await row()).id);
    t.world.movie.movieFile = file(9, { size: GiB });
    t.world.command = "completed";
    await run();
    expect(await row(1)).toMatchObject({ state: "attention", reason: expect.stringContaining("aren’t as expected") });
  });

  it("needs library write and takes only an id", async () => {
    await replaced();
    const id = (await row()).id;
    signIn("user", { library: "read" });
    expect(await restoreReplaced(id)).toEqual({ ok: false, message: "You may not change the library." });
    signIn();
    expect(await restoreReplaced(`${BIN}/x` as never)).toMatchObject({ ok: false });
    expect(await restoreReplaced(9999)).toMatchObject({ ok: false });
    expect(t.world.sent).toEqual([]);
  });
});

describe("bringing a season back", () => {
  const replacedSeason = async (both = true) => {
    t.world.episodes.pop();
    await start(SEASON);
    await run();
    t.world.queue.sonarr = [1, 2].map((e) => ({ id: e, downloadId: "DL1", episodeId: 50 + e, sizeleft: 0, trackedDownloadState: "importPending" }));
    [1, 2].forEach((e) => t.importEpisode(e));
    const more = (e: number) => ({ series: HARBOUR, episodes: [{ id: 50 + e }] });
    inBin("Harbour/Season/Old.11.mkv", 60 * GiB, more(1));
    if (both) inBin("Harbour/Season/Old.12.mkv", 60 * GiB, more(2));
    t.world.queue.sonarr = [];
    await run();
    expect((await row()).state).toBe("done");
    t.world.sent = [];
  };

  it("brings all of it back at once", async () => {
    await replacedSeason();
    expect(await restoreReplaced((await row()).id)).toMatchObject({ ok: true });
    expect(sent("/api/v3/command")[0].body.files).toMatchObject([
      { seriesId: 5, episodeIds: [51], releaseType: "singleEpisode" },
      { seriesId: 5, episodeIds: [52] },
    ]);
    t.world.episodeFiles = [11, 12].map((id) => file(id + 20, { seasonNumber: 2 }));
    t.world.episodes.forEach((e, i) => (e.episodeFileId = 31 + i));
    t.world.history.push(...[51, 52].map((episodeId, i) => ({ id: 20 + i, eventType: "downloadFolderImported", episodeId })));
    t.world.command = "completed";
    await run();
    expect(await row(1)).toMatchObject({ state: "done", newFiles: [{ fileId: 31 }, { fileId: 32 }] });
    expect(t.world.season).toBe(false);
  });

  it("isn't offered with one file missing", async () => {
    await replacedSeason(false);
    expect(await offered("?kind=series&id=900")).toEqual([]);
    expect(await restoreReplaced((await row()).id)).toMatchObject({ ok: false });
  });

  it("brings nothing back when one file went since", async () => {
    await replacedSeason();
    t.world.binFiles.pop();
    expect(await restoreReplaced((await row()).id)).toMatchObject({ ok: false, message: expect.stringContaining("any more") });
    expect(t.world.sent).toEqual([]);
  });

  it("is refused when a file here holds an episode more", async () => {
    await replacedSeason();
    t.world.episodes.push({ id: 53, seasonNumber: 2, episodeNumber: 3, episodeFileId: 22, monitored: true });
    expect(await restoreReplaced((await row()).id)).toMatchObject({ ok: false, message: expect.stringContaining("has changed") });
  });
});
