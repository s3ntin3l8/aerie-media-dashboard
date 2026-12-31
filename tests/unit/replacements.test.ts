// Replacing a file with a chosen release: the real actions, route and job against a stubbed fetch
// and a real database.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, onTestFinished } from "vitest";
import { NextRequest } from "next/server";
import { readdirSync, readFileSync } from "node:fs";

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

import { allowReplacementUpgrades, retryReplacementImport, startReplacement } from "@/app/(portal)/library/actions";
import { GET } from "@/app/api/library/replacements/route";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { JOBS } from "@/lib/background/jobs";
import { replacementsJob } from "@/lib/background/replacements";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { searchReleases } from "@/lib/media/releases";
import type { LanguageWarning } from "@/lib/media/fileFactTypes";
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import type { ReplacementList } from "@/lib/media/replacementTypes";
import { addRow } from "@/lib/media/replacements/store";
import { GiB, makeWorld, media, NOT_BETTER, RELEASE } from "./replacementsWorld";

const MIN = 60_000;
const START = new Date("2026-10-15T10:00:00Z").getTime();
const MOVIE: MonitorTarget = { kind: "movie", tmdbId: 100 };
const SEASON: MonitorTarget = { kind: "series", tvdbId: 900, season: 2 };

let t: ReturnType<typeof makeWorld>;
let user: { id: string; name: string; role: "admin" | "user"; groups: never[]; levels: SectionLevels };

const signIn = (role: "admin" | "user" = "admin", levels: Partial<SectionLevels> = ADMIN_LEVELS) => {
  user = { id: "u1", name: "Bo", role, groups: [], levels: { ...NO_LEVELS, ...levels } };
  vi.mocked(getSessionUser).mockResolvedValue(user as never);
};

async function search(target: MonitorTarget = MOVIE) {
  t.world.releases = [target.kind === "movie" ? t.movieRelease() : t.packRelease()];
  const found = await searchReleases(user as never, target);
  if (found.status !== "done") throw new Error(found.status);
  return found.searchId;
}
const start = async (target: MonitorTarget = MOVIE, confirmNoBin?: boolean, confirmLanguages?: LanguageWarning) =>
  startReplacement({ searchId: await search(target), index: 0, confirmNoBin, confirmLanguages });

const DAY_MS = 86_400_000;
const rows = () => db.select().from(schema.replacements);
const row = async (i = 0) => (await rows())[i];
const log = async () => (await db.select().from(schema.actionLog)).map((l) => `${l.action}|${l.userName}|${l.ok}`);
const writes = (path: string) => t.world.sent.filter((s) => s.path === path);
const grabs = () => writes("/api/v3/release").length;
const imports = () => writes("/api/v3/command").length;

/** As after a restart: nothing is remembered but the database. */
const forget = () => {
  const g = globalThis as Record<string, unknown>;
  for (const key of ["__aerieReplacements", "__aerieImports"]) (g[key] as { busy?: Set<number>; clear?: () => void } | undefined)?.busy?.clear();
};
const run = async (after = MIN) => {
  vi.setSystemTime(Date.now() + after);
  forget();
  clearTtlCache();
  await replacementsJob.run(new AbortController().signal);
};

const list = async (query = "") => (await (await GET(new NextRequest(`http://app/api/library/replacements${query}`))).json()) as ReplacementList;

beforeAll(async () => {
  await ensureDb();
  await db.insert(schema.users).values({ id: "u1", name: "Bo Jones", email: "bo@example.com", role: "user", createdAt: new Date() } as never).onConflictDoNothing();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
  t = makeWorld();
  vi.stubGlobal("fetch", t.fetchMock);
  signIn();
  clearTtlCache();
  await db.delete(schema.replacements);
  await db.delete(schema.actionLog);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("starting", () => {
  it("is registered as a job", () => {
    expect(JOBS).toContain(replacementsJob);
  });

  it("stores the old file, turns monitoring off and then grabs", async () => {
    expect(await start()).toMatchObject({ ok: true });
    expect(await row()).toMatchObject({
      state: "downloading",
      downloadId: null,
      historyAfter: 0,
      recycleBin: true,
      releaseTitle: RELEASE,
      releaseScore: 50,
      byUserId: "u1",
      monitoredBefore: { title: true, episodeIds: [] },
      oldFiles: [{ fileId: 1, name: "Old.1.mkv", sizeBytes: 60 * GiB, score: 100 }],
    });
    expect(t.world.sent.map((s) => s.path)).toEqual(["/api/v3/movie/editor", "/api/v3/release"]);
    expect(t.world.movie.monitored).toBe(false);
    expect(await log()).toEqual(["Replace file|Bo|true"]);
  });

  /** How often the movie, record and file, was asked for. */
  const movieReads = () => t.fetchMock.mock.calls.filter(([url]) => String(url).includes("/api/v3/movie?tmdbId=")).length;

  it("reads the movie once to start with", async () => {
    const searchId = await search();
    t.fetchMock.mockClear();
    expect(await startReplacement({ searchId, index: 0 })).toMatchObject({ ok: true });
    expect(movieReads()).toBe(1);
  });

  it("reads a movie again after the history, so that an import just before isn't taken for a failure", async () => {
    await start();
    t.world.override = (path) => {
      if (path.startsWith("/api/v3/history/")) t.importMovie();
      return undefined;
    };
    // The record found first still has the old file: it has to be read a second time.
    t.fetchMock.mockClear();
    await run();
    expect(movieReads()).toBe(2);
    expect((await row()).state).toBe("done");
  });

  it("replaces a protected title too: keeping it is about removing it", async () => {
    await db.insert(schema.keptTitles).values({ kind: "movie", externalId: (MOVIE as { tmdbId: number }).tmdbId, title: "Old", userId: "u1", keptAt: new Date(), until: new Date(Date.now() + DAY_MS) });
    expect(await start()).toMatchObject({ ok: true });
    await db.delete(schema.keptTitles);
  });

  it("needs library write", async () => {
    const searchId = await search();
    signIn("user", { library: "read" });
    expect(await startReplacement({ searchId, index: 0 })).toEqual({ ok: false, message: "You may not change the library." });
    expect(await retryReplacementImport(1)).toMatchObject({ ok: false });
    expect(await allowReplacementUpgrades(1)).toMatchObject({ ok: false });
    expect(t.world.sent).toEqual([]);
  });

  it("asks to search again when the results are gone, and refuses bad input", async () => {
    expect(await startReplacement({ searchId: "nope", index: 0 })).toMatchObject({ ok: false, searchAgain: true });
    expect(await startReplacement({ searchId: await search(), index: 9 })).toMatchObject({ ok: false });
    expect(await startReplacement({ searchId: 3, index: 0 } as never)).toMatchObject({ ok: false });
    expect(await rows()).toEqual([]);
  });

  it("refuses a release that would lose something, read from the file as it is now", async () => {
    const searchId = await search();
    t.world.movie.movieFile!.mediaInfo = media({ resolution: "1920x1080" });
    expect(await startReplacement({ searchId, index: 0 })).toEqual({ ok: false, message: "It's 4K, not 1080p." });
    expect(t.world.sent).toEqual([]);
  });

  it("refuses when there is no file", async () => {
    const searchId = await search();
    t.world.movie.movieFile = undefined;
    expect(await startReplacement({ searchId, index: 0 })).toMatchObject({ ok: false, message: "There is no file here to replace." });
  });

  it.each([
    ["", "none", "There is no recycle bin, so this can’t be undone."],
    [null, "unknown", "It couldn’t be checked whether there is a recycle bin, so deleting may not be undoable."],
  ])("asks for a confirmation when the recycle bin is %j", async (bin, confirm, message) => {
    t.world.bin = bin;
    expect(await start()).toEqual({ ok: false, confirm, message });
    expect(await start(MOVIE, "yes" as never)).toMatchObject({ confirm });
    expect(t.world.sent).toEqual([]);
    expect(await rows()).toEqual([]);
    expect(await start(MOVIE, true)).toMatchObject({ ok: true });
    expect((await row()).recycleBin).toBe(bin === null ? null : false);
  });

  const german = { lost: ["German"] };
  const twoLanguages = () => (t.world.movie.movieFile!.mediaInfo = media({ audioLanguages: "eng/ger" }));

  it("asks before a language is lost, and stores what was confirmed", async () => {
    twoLanguages();
    expect(await start()).toEqual({ ok: false, message: "Would lose German.", languages: german });
    expect(t.world.sent).toEqual([]);
    expect(await rows()).toEqual([]);
    // More confirmed than applies is fine; what is stored is what applies.
    expect(await start(MOVIE, undefined, { lost: ["German", "French"], currentUnlabelled: true })).toMatchObject({ ok: true });
    expect((await row()).languageWarnings).toEqual(german);
  });

  it("stores nothing when there was nothing to warn of", async () => {
    await start(MOVIE, undefined, german);
    expect((await row()).languageWarnings).toBeNull();
  });

  it("asks again for a warning that is new since the search", async () => {
    const searchId = await search();
    t.world.movie.movieFile!.mediaInfo = media({ audioLanguages: "eng/ger/fre" });
    expect(await startReplacement({ searchId, index: 0, confirmLanguages: german })).toMatchObject({ ok: false, languages: { lost: ["German", "French"] } });
    t.world.movie.movieFile!.mediaInfo = media({ audioLanguages: "eng/ger/und" });
    expect(await startReplacement({ searchId, index: 0, confirmLanguages: german })).toMatchObject({ ok: false, languages: { ...german, currentUnlabelled: true } });
    expect(t.world.sent).toEqual([]);
  });

  it("doesn't take one confirmation for the other", async () => {
    twoLanguages();
    t.world.bin = "";
    const asked = { ok: false, confirm: "none", languages: german, message: "Would lose German. There is no recycle bin, so this can’t be undone." };
    expect(await start()).toEqual(asked);
    expect(await start(MOVIE, true)).toEqual(asked);
    expect(await start(MOVIE, undefined, german)).toEqual(asked);
    expect(t.world.sent).toEqual([]);
    expect(await start(MOVIE, true, german)).toMatchObject({ ok: true });
  });

  it.each([null, "German", { lost: "German" }, { lost: [1] }, { lost: ["x".repeat(101)] }, { lost: [], releaseUnknown: "yes" }, { lost: [], currentUnlabelled: false }])(
    "refuses a confirmation the page never sends: %j",
    async (confirmLanguages) => {
      twoLanguages();
      expect(await start(MOVIE, undefined, confirmLanguages as never)).toEqual({ ok: false, message: "That release can't replace a file." });
      expect(t.world.sent).toEqual([]);
    },
  );

  it("runs at most five at a time, also when two start at once", async () => {
    const other = (externalId: number) => ({
      kind: "movie" as const, externalId, title: "Other", serviceId: "radarr" as const, recordId: externalId, oldFiles: [], releaseTitle: "x",
      releaseSize: 1, state: "downloading" as const, monitoredBefore: { title: true, episodeIds: [] }, byUserId: "u1", createdAt: new Date(), updatedAt: new Date(),
    });
    for (let i = 1; i <= 4; i++) await addRow(other(i));
    const first = await search();
    const second = await search(SEASON);
    const results = await Promise.all([startReplacement({ searchId: first, index: 0 }), startReplacement({ searchId: second, index: 0 })]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ message: expect.stringContaining("5 replacements are running") });
    expect(await rows()).toHaveLength(5);
  });

  it("refuses a second one for a title that already has one running", async () => {
    await start();
    expect(await start()).toEqual({ ok: false, message: "This is already being replaced." });
    expect(grabs()).toBe(1);
  });

  it("puts monitoring back when the grab is refused", async () => {
    t.world.override = (path, method) => (path === "/api/v3/release" && method === "POST" ? Response.json({ message: "no client" }, { status: 409 }) : undefined);
    expect(await start()).toMatchObject({ ok: false, message: expect.stringContaining("couldn't be grabbed") });
    expect(await row()).toMatchObject({ state: "failed", keep: false });
    expect(t.world.movie.monitored).toBe(true);
    expect(await log()).toEqual(["Replace file|Bo|false", "Restore monitoring|Bo Jones|true"]);
  });

  it("says to search again when Radarr no longer has the release", async () => {
    t.world.override = (path, method) => (path === "/api/v3/release" && method === "POST" ? new Response(null, { status: 404 }) : undefined);
    expect(await start()).toMatchObject({ ok: false, searchAgain: true });
    expect(t.world.movie.monitored).toBe(true);
  });

  it("leaves it to the job when no clear answer came, and gives up after ten minutes", async () => {
    t.world.override = (path, method) => (path === "/api/v3/release" && method === "POST" ? new Response(null, { status: 502 }) : undefined);
    expect(await start()).toMatchObject({ ok: false, message: expect.stringContaining("keeps watching") });
    expect((await row()).state).toBe("downloading");
    await run(5 * MIN);
    expect((await row()).state).toBe("downloading");
    await run(6 * MIN);
    expect(await row()).toMatchObject({ state: "failed", reason: "The download never showed up. The old file is as it was." });
    expect(t.world.movie.monitored).toBe(true);
    expect(grabs()).toBe(1);
  });

  it("doesn't grab when monitoring can't be turned off", async () => {
    t.world.override = (path) => (path === "/api/v3/movie/editor" ? new Response(null, { status: 500 }) : undefined);
    expect(await start()).toMatchObject({ ok: false, message: expect.stringContaining("Nothing was grabbed") });
    expect(grabs()).toBe(0);
    expect(await row()).toMatchObject({ state: "failed", keep: true });
    // Another try is refused until monitoring is back.
    expect(await start()).toMatchObject({ ok: false, message: expect.stringContaining("earlier try") });
    t.world.override = () => undefined;
    await run();
    expect((await row()).keep).toBe(false);
  });
});

describe("following a movie", () => {
  const started = async (bin: string | null = "/srv/.recycle") => {
    t.world.bin = bin;
    await start(MOVIE, true);
    await run();
    expect((await row()).downloadId).toBe("DL1");
    t.world.sent = [];
  };
  const queued = () => [{ id: 1, downloadId: "DL1", movie: { tmdbId: 100 }, size: 10, sizeleft: 5, status: "downloading", trackedDownloadState: "downloading" }];

  it("waits while it downloads, however long", async () => {
    await started();
    t.world.queue.radarr = queued();
    await run(MIN);
    await run(60 * MIN);
    expect((await row()).state).toBe("downloading");
    expect(t.world.sent).toEqual([]);
  });

  it("imports by hand when a lower score is the only objection, once, across restarts", async () => {
    await started();
    t.refused();
    await run();
    expect(await row()).toMatchObject({ state: "importing", importCommandId: 99 });
    expect((await row()).importSentAt).toBeInstanceOf(Date);
    await run();
    await run();
    expect(imports()).toBe(1);
    expect(writes("/api/v3/command")[0].body).toMatchObject({ name: "ManualImport", files: [{ path: "/dl/new/Film.mkv", movieId: 7, downloadId: "DL1" }] });

    t.importMovie();
    t.world.command = "completed";
    await run();
    expect(await row()).toMatchObject({ state: "done", reason: null, keep: true, newFiles: [{ fileId: 2 }] });
    expect(t.world.movie.monitored).toBe(false);
    expect(await log()).toContain("Import replacement|Bo Jones|true");
  });

  it("takes an import that happened without help as done", async () => {
    await started();
    t.importMovie();
    await run();
    expect((await row()).state).toBe("done");
    expect(t.world.sent).toEqual([]);
  });

  it("asks a person for any other objection", async () => {
    await started();
    t.refused([NOT_BETTER, "Sample"]);
    await run();
    expect(await row()).toMatchObject({ state: "attention", reason: "It wasn't imported: Sample" });
    expect(imports()).toBe(0);
  });

  it.each(["Permissions error on /srv/media/Film/Film.mkv", "Can't open D:\\films\\a.mkv", "See http://radarr.lan/x"])(
    "keeps folders and addresses out of the reason (%s)",
    async (rejection) => {
      await started();
      t.refused([NOT_BETTER, rejection]);
      await run();
      expect((await row()).reason).toBe("It wasn't imported. Look at it under Downloads.");
    },
  );

  it("asks a person when the download is blocked for something else", async () => {
    await started();
    t.refused(["Unable to parse file"], "importBlocked");
    await run();
    expect(await row()).toMatchObject({ state: "attention", reason: expect.stringContaining("Look at it under Downloads") });
  });

  it.each([
    ["another title", { movie: { id: 8, tmdbId: 101 } }],
    ["no match", { movie: undefined }],
  ])("doesn't import a file of %s", async (_name, more) => {
    await started();
    t.refused();
    Object.assign(t.world.importFiles[0], more);
    await run();
    expect((await row()).reason).toBe("A file in the download doesn't belong to what was to be replaced.");
    expect(imports()).toBe(0);
  });

  it("doesn't import over a file that changed in the meantime", async () => {
    await started();
    t.refused();
    t.world.movie.movieFile = { ...t.world.movie.movieFile!, id: 40 };
    await run();
    expect((await row()).reason).toContain("has changed since the start");
    expect(imports()).toBe(0);
  });

  it("doesn't import when the recycle bin is gone since the start, and waits when it can't be read", async () => {
    await started();
    t.refused();
    t.world.bin = null;
    await run();
    expect((await row()).state).toBe("downloading");
    t.world.bin = "";
    await run();
    expect(await row()).toMatchObject({ state: "attention", reason: expect.stringContaining("there is none now") });
    expect(imports()).toBe(0);
  });

  it("says what the new file lost, and where the old one is", async () => {
    await started();
    t.importMovie(media({ videoDynamicRangeType: "HDR10" }));
    await run();
    expect(await row()).toMatchObject({ state: "attention", reason: "The new file has no Dolby Vision" });
    expect((await list()).items[0]).toMatchObject({ oldFile: "bin", may: { retryImport: false, allowUpgrades: true }, keep: true });
  });

  describe("languages after the import", () => {
    const replaced = async (old: string, confirmed: LanguageWarning | undefined, next: string, release: Record<string, unknown> = {}, type = "DV HDR10") => {
      t.world.movie.movieFile!.mediaInfo = media({ audioLanguages: old });
      t.world.releases = [t.movieRelease(release)];
      const found = await searchReleases(user as never, MOVIE);
      if (found.status !== "done") throw new Error(found.status);
      expect(await startReplacement({ searchId: found.searchId, index: 0, confirmLanguages: confirmed })).toMatchObject({ ok: true });
      await run();
      t.importMovie(media({ audioLanguages: next, videoDynamicRangeType: type }));
      await run();
      return row();
    };
    const noLanguage = { languages: [] };

    it.each<[string, string, LanguageWarning | undefined, string, Record<string, unknown>, string | null]>([
      ["a warned loss", "eng/ger", { lost: ["German"] }, "eng", {}, null],
      ["a loss nobody was warned of", "eng/ger", { lost: ["German"] }, "ger", {}, "The new file has no English sound"],
      ["one of two warned", "eng/ger/fre", { lost: ["German", "French"] }, "ger", {}, "The new file has no English sound"],
      ["unknown and warned", "eng", { lost: [], releaseUnknown: true }, "und", noLanguage, null],
      ["unknown and not warned", "eng", undefined, "und", {}, "The languages of the new file can't be read"],
      ["unknown before and after", "und", { lost: [], currentUnlabelled: true }, "", {}, null],
      ["no language named, and one gone", "eng/ger", { lost: [], releaseUnknown: true }, "eng", noLanguage, "The new file has no German sound"],
      ["unlabelled tracks before", "eng/und", { lost: [], currentUnlabelled: true }, "eng", {}, null],
      ["unlabelled tracks in the new file", "eng/ger", undefined, "eng/und", { languages: [{ name: "English" }, { name: "German" }] }, "The new file has no German sound"],
    ])("%s", async (_name, old, confirmed, next, release, reason) => {
      expect(await replaced(old, confirmed, next, release)).toMatchObject({ state: reason ? "attention" : "done", reason });
    });

    it("still asks about the picture, without the warned language", async () => {
      expect(await replaced("eng/ger", { lost: ["German"] }, "eng", {}, "HDR10")).toMatchObject({ reason: "The new file has no Dolby Vision" });
    });

    it("takes a row from before, without the column, as warned of nothing", async () => {
      await replaced("eng/ger", { lost: ["German"] }, "eng");
      await db.update(schema.replacements).set({ state: "importing", languageWarnings: null });
      await run();
      expect(await row()).toMatchObject({ state: "attention", reason: "The new file has no German sound" });
    });
  });

  it("waits for the details of the new file, within limits", async () => {
    await started();
    t.importMovie();
    t.world.movie.movieFile!.mediaInfo = undefined as never;
    await run();
    expect((await row()).state).toBe("importing");
    await run(20 * MIN);
    expect(await row()).toMatchObject({ state: "attention", reason: "The details of the new file can't be read" });
  });

  it.each([
    ["/srv/.recycle", "The old file is in the recycle bin and has to be restored: Old.1.mkv"],
    ["", "The old file is gone, and the new one isn't in the library yet"],
    [null, "The old file may be gone, and the new one isn't in the library yet. It couldn't be checked whether there is a recycle bin."],
  ])("says where the old file is when the import fails halfway (bin %j)", async (bin, reason) => {
    await started(bin);
    t.refused();
    await run();
    t.world.movie.movieFile = undefined;
    t.world.command = "failed";
    await run();
    expect(await row()).toMatchObject({ state: "attention", reason });
    expect((await list()).items[0].may.retryImport).toBe(true);
    await run();
    expect(imports()).toBe(1);
  });

  it("says the old file is still there when the import did nothing", async () => {
    await started();
    t.refused();
    await run();
    t.world.command = "completed";
    await run();
    expect((await row()).reason).toBe("The import didn't work. The old file is still there.");
  });

  it("never sends a second command when it doesn't know whether the first went out", async () => {
    await started();
    t.refused();
    t.world.override = (path, method) => (path === "/api/v3/command" && method === "POST" ? new Response(null, { status: 502 }) : undefined);
    await run();
    expect(await row()).toMatchObject({ state: "importing", importCommandId: null });
    await run(2 * MIN);
    expect((await row()).state).toBe("importing");
    await run(15 * MIN);
    expect((await row()).state).toBe("attention");
    expect(imports()).toBe(1);
  });

  it("asks a person at once when the import is refused, or runs for too long", async () => {
    await started();
    t.refused();
    t.world.override = (path, method) => (path === "/api/v3/command" && method === "POST" ? new Response(null, { status: 400 }) : undefined);
    await run();
    expect((await row()).reason).toBe("The import was refused. The old file is still there.");
  });

  it("gives up on a command that never ends, and takes a forgotten one as over", async () => {
    await started();
    t.refused();
    await run();
    await run(61 * MIN);
    expect((await row()).state).toBe("attention");
    await db.update(schema.replacements).set({ state: "importing" });
    t.world.override = (path) => (path === "/api/v3/command/99" ? new Response(null, { status: 404 }) : undefined);
    await run();
    expect((await row()).state).toBe("attention");
  });

  it("restores monitoring after a failed download, and says when another one was started", async () => {
    await started();
    t.world.history.push({ id: 5, eventType: "downloadFailed", downloadId: "DL1" }, { id: 6, eventType: "grabbed", downloadId: "DL2" });
    await run();
    expect(await row()).toMatchObject({ state: "failed", keep: false, reason: expect.stringContaining("Another download was started by itself") });
    expect(t.world.movie.monitored).toBe(true);
    expect(t.world.movie.movieFile!.id).toBe(1);
  });

  it("takes a removed download as failed only some time after it was last seen", async () => {
    await started();
    t.world.queue.radarr = queued();
    await run(30 * MIN);
    t.world.queue.radarr = [];
    await run(5 * MIN);
    expect((await row()).state).toBe("downloading");
    await run(6 * MIN);
    expect((await row()).state).toBe("failed");
  });

  it("tries to put monitoring back again until it works", async () => {
    await started();
    t.world.history.push({ id: 5, eventType: "downloadFailed", downloadId: "DL1" });
    t.world.override = (path) => (path === "/api/v3/movie/editor" ? new Response(null, { status: 500 }) : undefined);
    await run();
    expect(await row()).toMatchObject({ state: "failed", keep: true });
    t.world.override = () => undefined;
    await run();
    expect((await row()).keep).toBe(false);
    expect(t.world.movie.monitored).toBe(true);
  });

  it("changes nothing while Radarr can't be read, and stops writing when out of time", async () => {
    await started();
    t.refused();
    t.world.override = (path) => (path === "/api/v3/queue" ? new Response(null, { status: 500 }) : undefined);
    await run();
    expect((await row()).state).toBe("downloading");
    t.world.override = () => undefined;
    const controller = new AbortController();
    t.world.override = (path) => {
      if (path === "/api/v3/manualimport") controller.abort();
      return undefined;
    };
    await replacementsJob.run(controller.signal);
    expect((await row()).state).toBe("downloading");
    expect(imports()).toBe(0);
  });

  // The job's time can run out while one of its own writes is under way.
  it.each([
    ["noting the download", { downloadId: null }, () => {}],
    ["noting that it is still in the queue", { downloadId: "DL1" }, () => t.refused([], "importBlocked")],
  ])("writes nothing more once aborted while %s", async (_, patch, prepare) => {
    await started();
    await db.update(schema.replacements).set(patch);
    prepare();
    // Without the abort this would settle the row, one way or the other.
    if (!patch.downloadId) t.world.history.push({ id: 5, eventType: "downloadFailed", downloadId: "DL1" });
    const controller = new AbortController();
    const update = db.update.bind(db);
    const spy = vi.spyOn(db, "update").mockImplementation((table) => {
      controller.abort();
      return update(table);
    });
    onTestFinished(() => spy.mockRestore());
    await replacementsJob.run(controller.signal);
    expect(spy).toHaveBeenCalledTimes(1);
    expect((await row()).state).toBe("downloading");
    expect(t.world.movie.monitored).toBe(false);
  });

  it("asks a person when the title is gone", async () => {
    await started();
    t.world.movie.tmdbId = 1;
    await run();
    expect(await row()).toMatchObject({ state: "attention", keep: false, reason: expect.stringContaining("removed") });
  });
});

describe("a season pack", () => {
  const before = () => ({ season: t.world.season, episodes: t.world.episodes.map((e) => e.monitored) });
  const started = async () => {
    // No gaps: the season as a whole.
    t.world.episodes.pop();
    await start(SEASON);
    await run();
    expect(await row()).toMatchObject({
      downloadId: "DL1",
      season: 2,
      episodes: null,
      monitoredBefore: { title: true, episodeIds: [51], allEpisodeIds: [51, 52] },
    });
    t.world.sent = [];
  };
  const refused = (...files: Record<string, unknown>[]) => {
    t.world.queue.sonarr = [1, 2].map((e) => ({
      id: e, downloadId: "DL1", episodeId: 50 + e, sizeleft: 0, trackedDownloadState: "importPending", statusMessages: [{ messages: [NOT_BETTER] }],
    }));
    t.world.importFiles = files;
  };

  it("turns the season on again when nothing was", async () => {
    t.world.season = false;
    t.world.episodes.forEach((e) => (e.monitored = false));
    t.world.episodes.pop();
    await start(SEASON);
    await run();
    [1, 2].forEach((e) => t.importEpisode(e));
    await run();
    await allowReplacementUpgrades((await row()).id);
    expect(before()).toEqual({ season: true, episodes: [true, true] });
  });

  it("asks for a person when one file of the season lost a language nobody was warned of", async () => {
    t.world.episodes.pop();
    t.world.episodeFiles.forEach((f) => (f.mediaInfo = media({ audioLanguages: "eng/ger/fre" })));
    // The pack names English and German: French is warned of.
    t.world.releases = [t.packRelease({ languages: [{ name: "English" }, { name: "German" }] })];
    const found = await searchReleases(user as never, SEASON);
    if (found.status !== "done") throw new Error(found.status);
    expect(await startReplacement({ searchId: found.searchId, index: 0, confirmLanguages: { lost: ["French"] } })).toMatchObject({ ok: true });
    await run();
    [1, 2].forEach((e) => t.importEpisode(e));
    t.world.episodeFiles.find((f) => f.id === 21)!.mediaInfo = media({ audioLanguages: "eng/ger" });
    t.world.episodeFiles.find((f) => f.id === 22)!.mediaInfo = media({ audioLanguages: "eng" });
    await run();
    expect(await row()).toMatchObject({ state: "attention", reason: "The new file has no German sound", languageWarnings: { lost: ["French"] } });
  });

  it("turns a season without gaps off and puts exactly the same back", async () => {
    await started();
    expect(before()).toEqual({ season: false, episodes: [false, false] });
    t.world.history.push({ id: 9, eventType: "downloadFailed", downloadId: "DL1", episodeId: 51 });
    await run();
    expect((await row()).state).toBe("failed");
    expect(before()).toEqual({ season: true, episodes: [true, false] });
  });

  it("is imported as one, all episodes", async () => {
    await started();
    refused(t.packFile(1), t.packFile(2));
    await run();
    expect(writes("/api/v3/command")[0].body.files).toHaveLength(2);
    t.importEpisode(1);
    t.importEpisode(2);
    t.world.command = "completed";
    await run();
    expect((await row()).state).toBe("done");
  });

  it("imports only what Sonarr didn't import itself", async () => {
    await started();
    refused(t.packFile(1, ["Episode file already imported"]), t.packFile(2));
    t.importEpisode(1);
    await run();
    expect(writes("/api/v3/command")[0].body.files).toMatchObject([{ path: "/dl/pack/e2.mkv" }]);
  });

  it("doesn't import a pack that misses an episode", async () => {
    await started();
    refused(t.packFile(1));
    await run();
    expect((await row()).reason).toBe("The download doesn't hold every episode that would be replaced.");
    expect(imports()).toBe(0);
  });

  it("says so when not every episode arrived", async () => {
    await started();
    refused(t.packFile(1), t.packFile(2));
    await run();
    t.importEpisode(1);
    t.world.command = "completed";
    await run();
    expect((await row()).reason).toBe("Not every episode was imported.");
  });

  it("refuses a release that doesn't hold every episode, at the start", async () => {
    const searchId = await (async () => {
      t.world.releases = [t.packRelease({ fullSeason: false, episodeNumbers: [1] })];
      const found = await searchReleases(user as never, SEASON);
      return found.status === "done" ? found.searchId : "";
    })();
    expect(await startReplacement({ searchId, index: 0 })).toMatchObject({ ok: false, message: expect.stringContaining("every episode") });
    expect(t.world.sent).toEqual([]);
  });

  it("refuses a release with more episodes than the one file", async () => {
    t.world.releases = [t.packRelease({ fullSeason: false, episodeNumbers: [1, 2] })];
    t.world.override = (path) => (path === "/api/v3/episode" ? Response.json(t.world.episodes) : undefined);
    const found = await searchReleases(user as never, { ...SEASON, episodes: [1] } as MonitorTarget);
    const searchId = found.status === "done" ? found.searchId : "";
    expect(await startReplacement({ searchId, index: 0 })).toEqual({ ok: false, message: "This release holds more episodes than would be replaced." });
    expect(t.world.sent).toEqual([]);
  });

  it("replaces one episode, and leaves the season alone", async () => {
    const target: MonitorTarget = { ...SEASON, episodes: [1] } as MonitorTarget;
    t.world.releases = [t.packRelease({ fullSeason: false, episodeNumbers: [1], size: 30 * GiB })];
    t.world.override = (path) => (path === "/api/v3/episode" ? Response.json(t.world.episodes) : undefined);
    const found = await searchReleases(user as never, target);
    const searchId = found.status === "done" ? found.searchId : "";
    expect(await startReplacement({ searchId, index: 0 })).toMatchObject({ ok: true });
    expect(await row()).toMatchObject({ episodes: [1], monitoredBefore: { title: true, episodeIds: [51], allEpisodeIds: [51] } });
    expect(before()).toEqual({ season: true, episodes: [false, false, true] });
  });
});

describe("a season that is still airing or has gaps", () => {
  const state = () => ({ season: t.world.season, episodes: t.world.episodes.map((e) => e.monitored) });
  /** Episodes 4 (unaired, monitored) and 5 (missing, not monitored) have no file, as 3. */
  const started = async () => {
    t.world.episodes.push(
      { id: 54, seasonNumber: 2, episodeNumber: 4, episodeFileId: undefined, monitored: true },
      { id: 55, seasonNumber: 2, episodeNumber: 5, episodeFileId: undefined, monitored: false },
    );
    await start(SEASON);
    await run();
    expect((await row()).monitoredBefore).toEqual({ title: true, episodeIds: [51], allEpisodeIds: [51, 52], seasonLeft: true });
    t.world.sent = [];
  };
  const pack = () => {
    t.world.queue.sonarr = [1, 2, 3].map((e) => ({
      id: e, downloadId: "DL1", episodeId: 50 + e, sizeleft: 0, trackedDownloadState: "importPending", statusMessages: [{ messages: [NOT_BETTER] }],
    }));
    t.world.importFiles = [t.packFile(1), t.packFile(2), t.packFile(3)];
  };
  const started0 = async () => {
    await start(SEASON);
    await run();
  };
  const brought0 = async () => {
    [1, 2].forEach((e) => t.importEpisode(e));
    await run();
  };
  const brought = async () => {
    await started();
    pack();
    await run();
    [1, 2, 3].forEach((e) => t.importEpisode(e));
    t.world.command = "completed";
  };

  it("leaves the season on and turns off only the episodes that are replaced", async () => {
    await started();
    expect(state()).toEqual({ season: true, episodes: [false, false, true, true, false] });
    expect(writes("/api/v3/series/5")).toEqual([]);
  });

  it("puts back exactly that after a failure", async () => {
    await started();
    t.world.history.push({ id: 9, eventType: "downloadFailed", downloadId: "DL1", episodeId: 51 });
    await run();
    expect((await row()).state).toBe("failed");
    expect(state()).toEqual({ season: true, episodes: [true, false, true, true, false] });
    expect(writes("/api/v3/series/5")).toEqual([]);
  });

  it("turns off what the pack also brought, and gives it back with “Allow upgrades again”", async () => {
    await brought();
    await run();
    expect(await row()).toMatchObject({ state: "done", monitoredBefore: { broughtOff: [53], broughtPending: false } });
    expect(state()).toEqual({ season: true, episodes: [false, false, false, true, false] });
    expect(await allowReplacementUpgrades((await row()).id)).toMatchObject({ ok: true });
    expect(state()).toEqual({ season: true, episodes: [true, false, true, true, false] });
  });

  it("waits for the command to end, as the other episodes come one by one", async () => {
    await started();
    pack();
    await run();
    [1, 2].forEach((e) => t.importEpisode(e));
    await run();
    expect((await row()).state).toBe("importing");
    t.importEpisode(3);
    t.world.command = "completed";
    await run();
    expect(state().episodes[2]).toBe(false);
  });

  it("tries again in the next run when they can't be turned off", async () => {
    await brought();
    t.world.override = (path) => (path === "/api/v3/episode/monitor" ? new Response(null, { status: 500 }) : undefined);
    await run();
    expect(await row()).toMatchObject({ state: "done", monitoredBefore: { broughtPending: true } });
    expect(state().episodes[2]).toBe(true);
    t.world.override = () => undefined;
    await run();
    expect(await row()).toMatchObject({ state: "done", monitoredBefore: { broughtOff: [53], broughtPending: false } });
    expect(state().episodes[2]).toBe(false);
  });

  it("turns the episodes on when nothing was, without touching the season", async () => {
    t.world.episodes.forEach((e) => (e.monitored = false));
    await started0();
    await brought0();
    await allowReplacementUpgrades((await row()).id);
    expect(state()).toEqual({ season: true, episodes: [true, true, false] });
    expect(writes("/api/v3/series/5")).toEqual([]);
  });

  it("forgets a note to try again once there is nothing left to turn off", async () => {
    await brought();
    t.world.override = (path) => (path === "/api/v3/episode/monitor" ? new Response(null, { status: 500 }) : undefined);
    await run();
    t.world.override = () => undefined;
    t.world.episodes[2].monitored = false;
    await run();
    expect((await row()).monitoredBefore.broughtPending).toBe(false);
  });

  it("waits while Sonarr is still importing the pack by itself", async () => {
    await started();
    [1, 2].forEach((e) => t.importEpisode(e));
    t.world.queue.sonarr = [{ id: 3, downloadId: "DL1", episodeId: 53, sizeleft: 0, trackedDownloadState: "importing" }];
    await run();
    expect((await row()).state).toBe("downloading");
    t.importEpisode(3);
    t.world.queue.sonarr = [];
    await run();
    expect((await row()).state).toBe("done");
    expect(state().episodes[2]).toBe(false);
  });
});

describe("what a person can do", () => {
  const halfway = async () => {
    await start();
    await run();
    t.refused();
    await run();
    t.world.movie.movieFile = undefined;
    t.world.command = "failed";
    await run();
    t.world.command = "completed";
    t.world.sent = [];
  };

  it("tries the import again, once", async () => {
    await halfway();
    const id = (await row()).id;
    expect(await retryReplacementImport(id)).toEqual({ ok: true, message: "The import started." });
    expect(await row()).toMatchObject({ state: "importing", importCommandId: 99 });
    expect(await retryReplacementImport(id)).toMatchObject({ ok: false });
    expect(imports()).toBe(1);
  });

  it("still knows what was warned of after trying the import again", async () => {
    t.world.movie.movieFile!.mediaInfo = media({ audioLanguages: "eng/ger" });
    await start(MOVIE, undefined, { lost: ["German"] });
    await run();
    t.refused();
    await run();
    t.world.command = "completed";
    await run();
    expect((await row()).state).toBe("attention");
    t.world.command = "started";
    forget();
    expect(await retryReplacementImport((await row()).id)).toMatchObject({ ok: true });
    t.importMovie();
    t.world.command = "completed";
    await run();
    expect(await row()).toMatchObject({ state: "done", reason: null });
  });

  it("doesn't import again what arrived meanwhile", async () => {
    await halfway();
    t.importMovie();
    expect(await retryReplacementImport((await row()).id)).toMatchObject({ ok: true, message: "It was imported in the meantime." });
    expect((await row()).state).toBe("done");
    expect(imports()).toBe(0);
  });

  it("says why it can't try again", async () => {
    await halfway();
    const id = (await row()).id;
    t.world.queue.radarr[0].sizeleft = 4;
    expect(await retryReplacementImport(id)).toMatchObject({ message: "The download hasn't finished yet." });
    t.world.queue.radarr = [];
    expect(await retryReplacementImport(id)).toMatchObject({ message: "The download isn't there any more." });
    t.refused(["Sample"]);
    expect(await retryReplacementImport(id)).toMatchObject({ message: "It wasn't imported: Sample" });
    t.refused();
    t.world.bin = null;
    expect(await retryReplacementImport(id)).toMatchObject({ message: expect.stringContaining("couldn't be read") });
    t.world.override = (path) => (path === "/api/v3/queue" ? new Response(null, { status: 500 }) : undefined);
    expect(await retryReplacementImport(id)).toMatchObject({ message: expect.stringContaining("couldn't be started") });
    expect(await retryReplacementImport(0)).toMatchObject({ ok: false });
    expect(imports()).toBe(0);
  });

  it("allows upgrades again, which turns monitoring back on", async () => {
    await start();
    await run();
    const id = (await row()).id;
    expect(await allowReplacementUpgrades(id)).toMatchObject({ ok: false });
    t.importMovie();
    await run();
    expect(await allowReplacementUpgrades(id)).toEqual({ ok: true, message: "Upgrades are allowed again." });
    expect(t.world.movie.monitored).toBe(true);
    expect((await row()).keep).toBe(false);
    expect((await list()).items[0]).toMatchObject({ keep: false, may: { allowUpgrades: false } });
    expect(await log()).toContain("Allow upgrades again|Bo|true");
  });

  it("turns monitoring on even when it was off before", async () => {
    t.world.movie.monitored = false;
    await start();
    await run();
    t.importMovie();
    await run();
    await allowReplacementUpgrades((await row()).id);
    expect(t.world.movie.monitored).toBe(true);
  });
});

describe("the list", () => {
  it("shows facts in words and nothing of the server", async () => {
    await start();
    await run();
    const { items } = await list();
    expect(items[0]).toMatchObject({
      title: "Film",
      state: "downloading",
      oldText: "4K, Dolby Vision, Dolby TrueHD Atmos",
      oldNames: ["Old.1.mkv"],
      oldSizeBytes: 60 * GiB,
      newSizeBytes: 30 * GiB,
      score: 50,
      oldFile: null,
      poster: expect.stringContaining("size=small"),
    });
    expect(items[0].newText).toContain("Dolby Vision");
    expect(JSON.stringify(items)).not.toMatch(/DL1|recycle\/|\/srv|binPath|commandId|downloadId/);
    signIn("user", { library: "write" });
    expect((await list()).items[0].poster).not.toContain("radarr");
  });

  it("keeps finished ones for 30 days, and a kept title for good on its page", async () => {
    await start();
    await run();
    t.importMovie();
    await run();
    await run(31 * 24 * 60 * MIN);
    expect((await list()).items).toEqual([]);
    expect((await list("?kind=movie&id=100")).items).toMatchObject([{ state: "done", keep: true }]);
    expect((await list("?kind=series&id=100")).items).toEqual([]);
  });

  it("is refused without a session or library write, and for a bad query", async () => {
    const get = async (query = "") => (await GET(new NextRequest(`http://app/api/library/replacements${query}`))).status;
    expect(await get("?kind=tv&id=1")).toBe(400);
    expect(await get("?kind=movie")).toBe(400);
    signIn("user", { library: "read" });
    expect(await get()).toBe(403);
    vi.mocked(auth).mockResolvedValueOnce(null as never);
    expect(await get()).toBe(401);
  });
});

it("keeps recording without a session out of actions and routes", () => {
  const files = readdirSync("app", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
  expect(files.filter((f) => readFileSync(`app/${f}`, "utf8").includes("runOperationFor"))).toEqual([]);
});
