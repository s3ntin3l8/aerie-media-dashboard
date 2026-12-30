// Choosing another release from a report: the real actions, inbox route, search route and job
// against a real database, with only fetch, the stored credentials, the session and the sending stubbed.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { rmSync } from "node:fs";

const databaseUrl = vi.hoisted(() => {
  const url = `file:${process.env.TMPDIR ?? "/tmp"}/aerie-replace-${process.pid}-${Date.now()}.db`;
  process.env.DATABASE_URL = url;
  vi.resetModules();
  return url;
});
const services = vi.hoisted(() => ({ on: [] as string[] }));
vi.mock("@/lib/integrations/registry", async (original) => ({
  ...(await original<object>()),
  getServiceConfigs: vi.fn(async () => services.on.map((id) => ({ id, name: id, cat: "media", host: id, active: true }))),
  getServiceSecret: vi.fn(async (id: string) => (services.on.includes(id) ? "key" : null)),
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `http://${id}`, apiKey: "key", insecureTls: false })),
}));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
const access = vi.hoisted(() => ({ hidden: [] as string[] }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn(async () => (s: { id: string }) => !access.hidden.includes(s.id)) }));
const notify = vi.hoisted(() => vi.fn());
vi.mock("@/lib/notifications/send", () => ({ notify }));
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn(async () => session.user) }));
vi.mock("@/auth", () => ({ auth: vi.fn(async () => (session.user ? { user: session.user } : null)) }));

import { NextRequest } from "next/server";
import { GET as inboxRoute } from "@/app/api/issues/inbox/route";
import { GET as searchRoute } from "@/app/api/media/releases/route";
import { closeReport } from "@/app/(portal)/requests/report-answer-actions";
import { replaceReportRelease } from "@/app/(portal)/requests/report-release-actions";
import { requestsJob } from "@/lib/background/requests";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { marks } from "@/lib/issues/marks";
import { MAX_LINKS, readLinks, saveLink, type ReplaceLink } from "@/lib/issues/replaceLink";
import { GONE_AFTER_MS } from "@/lib/media/downloadFollow";
import type { InboxReports } from "@/lib/issues/types";
import { overseerrStub } from "./overseerrIssuesStub";

const START = new Date("2026-10-15T10:00:00Z").getTime();

const PEOPLE = {
  admin: { id: "admin", name: "Admin", email: "admin@example.test", role: "admin", groups: [] as string[] },
  friend: { id: "friend", name: "Fran", email: "friend@example.test", role: "user", groups: ["r-friends"] },
  helper: { id: "helper", name: "Hal", email: "helper@example.test", role: "user", groups: [] as string[] },
};
const BOTH: Partial<SectionLevels> = { approvals: "write", library: "write" };
const as = (who: keyof typeof PEOPLE, levels: Partial<SectionLevels> = BOTH) => {
  session.user = { ...PEOPLE[who], levels: { ...NO_LEVELS, ...levels } };
};

type Row = { id: number; eventType: string; date: string; sourceTitle: string; downloadId?: string; episodeId?: number; data: Record<string, string> };

const NEW_NAME = "The.Matrix.1999.2160p-NEW";
const iso = (ms = Date.now()) => new Date(ms).toISOString();
const grabbed = (id: number, downloadId: string, sourceTitle: string, over: Partial<Row> = {}): Row => ({
  id,
  eventType: "grabbed",
  date: iso(START),
  sourceTitle,
  downloadId,
  data: { releaseSource: "Rss" },
  ...over,
});
const imported = (id: number, downloadId: string, fileId: number, over: Partial<Row> = {}): Row => ({
  id,
  eventType: "downloadFolderImported",
  date: iso(START),
  sourceTitle: "old",
  downloadId,
  data: { fileId: String(fileId) },
  ...over,
});

/** Radarr and Sonarr: one movie, one series with a season of three episodes. */
function arrStub() {
  const state = {
    history: { radarr: [] as Row[], sonarr: [] as Row[] },
    queue: { radarr: [] as object[], sonarr: [] as object[] },
    /** What a grab adds to the history; null adds nothing. */
    onGrab: null as null | ((svc: "radarr" | "sonarr") => Row[]),
    /** Newest first: what a search set off by the block would add. */
    onBlock: [] as Row[],
    config: { autoRedownloadFailed: true, autoRedownloadFailedFromInteractiveSearch: false } as Record<string, boolean>,
    /** `svc:path` that answers 500. */
    down: new Set<string>(),
    name: NEW_NAME,
    /** Every call to them, in order. */
    calls: [] as string[],
    episodes: [1, 2, 3].map((n) => ({ id: 100 + n, seasonNumber: 2, episodeNumber: n, episodeFileId: 200 + n })),
  };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  async function handle(input: string, init?: RequestInit): Promise<Response | undefined> {
    const url = new URL(input);
    const svc = url.hostname;
    if (svc !== "radarr" && svc !== "sonarr") return undefined;
    const path = url.pathname.replace("/api/v3/", "");
    const method = init?.method ?? "GET";
    state.calls.push(`${method} ${svc}:${path}`);
    if (state.down.has(`${svc}:${path.replace(/\/\d+$/, "")}`)) return json({ message: "boom" }, 500);
    if (path === "movie") return json([{ id: 4, tmdbId: 603, title: "The Matrix", movieFile: { id: 40, mediaInfo: { audioLanguages: "ita" } } }]);
    if (path === "series") return json([{ id: 5, tvdbId: 79201, title: "Thrones" }]);
    if (path === "episode") return json(state.episodes);
    if (path === "episodefile") return json([]);
    if (path === "config/downloadclient") return json(state.config);
    if (path === "history/movie" || path === "history/series") return json(state.history[svc]);
    if (path === "queue") return json({ totalRecords: state.queue[svc].length, records: state.queue[svc] });
    if (path.startsWith("history/failed/")) {
      state.history[svc].unshift(...state.onBlock);
      return json({});
    }
    if (path === "release" && method === "GET") {
      return json([{ guid: "g1", indexerId: 1, title: state.name, indexer: "Lantern", protocol: "usenet", size: 1 }]);
    }
    if (path === "release") {
      state.history[svc].unshift(...(state.onGrab?.(svc) ?? []));
      return json({});
    }
    return json({});
  }
  return { state, handle };
}

let stub = overseerrStub();
let arr = arrStub();
let now = START;
const tick = (ms = 60_000) => {
  now += ms;
  vi.setSystemTime(now);
  clearTtlCache();
};

const movie = () => stub.add(7, 2);
const series = (season: number, episode: number) =>
  stub.add(8, 2, { media: { id: 600, tmdbId: 1399, mediaType: "tv", tvdbId: 79201 }, problemSeason: season, problemEpisode: episode });

const searchFor = async (query: string) => {
  const res = await searchRoute(new NextRequest(`http://aerie.test/api/media/releases?${query}`));
  return ((await res.json()) as { searchId: string }).searchId;
};
const MOVIE = "kind=movie&id=603";
const choose = async (id = 7, query = MOVIE) => replaceReportRelease(id, { searchId: await searchFor(query), index: 0 });
const inbox = async () => ((await (await inboxRoute(new NextRequest("http://aerie.test/api/issues/inbox"))).json()) as InboxReports).reports;
const replacement = async () => {
  clearTtlCache();
  return (await inbox())[0].replacement;
};
const blocks = () => arr.state.calls.filter((c) => c.includes("history/failed"));
const log = async () => (await db.select().from(schema.actionLog)).map((r) => `${r.userName}: ${r.action} ${r.serviceId} ${r.target} ${r.ok}`);

/** The movie's file came from download OLD; a grab adds one for NEW. */
const usual = () => {
  arr.state.history.radarr = [imported(11, "OLD", 40), grabbed(10, "OLD", "The.Matrix.1999.1080p-OLD")];
  arr.state.onGrab = () => [grabbed(20, "NEW", NEW_NAME, { date: iso(), data: { releaseSource: "InteractiveSearch" } })];
};

beforeAll(async () => {
  await ensureDb();
  await db.insert(schema.groups).values([{ name: "r-friends" }]).onConflictDoNothing();
  await db.insert(schema.sectionPermissions).values([{ groupName: "r-friends", section: "requests", level: "write" }]);
  await db.insert(schema.users).values(Object.values(PEOPLE).map((p) => ({ ...p, createdAt: new Date(START) })));
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  now = START;
  vi.setSystemTime(now);
  clearTtlCache();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  stub = overseerrStub();
  arr = arrStub();
  usual();
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => (await arr.handle(input, init)) ?? stub.handle(input, init)));
  services.on = ["overseerr", "radarr", "sonarr"];
  access.hidden = [];
  await db.delete(schema.backgroundState);
  await db.delete(schema.actionLog);
  notify.mockReset().mockResolvedValue({ sent: 1, removed: 0, failed: 0, skipped: 0 });
  as("admin");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(() => rmSync(databaseUrl.replace("file:", ""), { force: true }));

describe("grab, then block", () => {
  beforeEach(() => void movie());

  it("finds the old grab before grabbing, grabs, and then marks the old one as failed", async () => {
    const result = await choose();
    expect(result).toEqual({
      ok: true,
      message: "The new release is on its way. The old release is blocked, so it isn’t chosen again. Radarr may also look for a release itself.",
    });
    const calls = arr.state.calls;
    const at = (c: string) => calls.indexOf(c);
    expect(at("GET radarr:history/movie")).toBeLessThan(at("POST radarr:release"));
    expect(at("POST radarr:release")).toBeLessThan(at("POST radarr:history/failed/10"));
    // The newest grab by now is the new release: blocking that one would undo the choice.
    expect(blocks()).toEqual(["POST radarr:history/failed/10"]);
    expect(await log()).toEqual([
      `Admin: Grab release radarr The Matrix: ${NEW_NAME} true`,
      "Admin: Block release radarr The Matrix: The.Matrix.1999.1080p-OLD true",
    ]);
    expect((await readLinks()).get(7)).toMatchObject({ downloadId: "NEW", block: "blocked" });
  });

  it("takes the grab of the file that is here, not the newest one", async () => {
    arr.state.history.radarr.unshift(grabbed(15, "LATER", "Never.imported"));
    await choose();
    expect(blocks()).toEqual(["POST radarr:history/failed/10"]);
  });

  it.each([
    ["no import event names the file", [grabbed(10, "OLD", "x")]],
    ["its import has no download id", [imported(11, "", 40), grabbed(10, "OLD", "x")]],
    ["its grab is gone", [imported(11, "OLD", 40)]],
  ])("goes on and says so when %s", async (_, history) => {
    arr.state.history.radarr = history;
    const result = await choose();
    expect(result).toMatchObject({ ok: true });
    expect((result as { message: string }).message).toContain("couldn’t be found in the history, so nothing was blocked");
    expect(arr.state.calls).toContain("POST radarr:release");
    expect(blocks()).toEqual([]);
  });

  it("goes on when the history can't be read", async () => {
    arr.state.down.add("radarr:history/movie");
    expect(await choose()).toMatchObject({ ok: true, message: expect.stringContaining("The history couldn’t be read") });
    expect(blocks()).toEqual([]);
  });

  it("blocks nothing when the grab fails", async () => {
    const searchId = await searchFor(MOVIE);
    arr.state.down.add("radarr:release");
    expect(await replaceReportRelease(7, { searchId, index: 0 })).toMatchObject({ ok: false });
    expect(blocks()).toEqual([]);
    expect((await readLinks()).size).toBe(0);
    expect(await log()).toHaveLength(1);
  });

  it("doesn't block the release that was picked again", async () => {
    arr.state.onGrab = () => [grabbed(20, "old", NEW_NAME, { date: iso() })];
    expect(await choose()).toMatchObject({ ok: true, message: expect.stringContaining("looks like the one that is here") });
    expect(blocks()).toEqual([]);
  });

  it("doesn't block a release of the same name that got a new download id", async () => {
    arr.state.name = "The.Matrix.1999.1080p-OLD";
    arr.state.onGrab = () => [grabbed(20, "NEW", "The.Matrix.1999.1080p-OLD", { date: iso() })];
    expect(await choose()).toMatchObject({ ok: true, message: expect.stringContaining("looks like the one that is here") });
    expect(blocks()).toEqual([]);
  });

  it("says when the block failed", async () => {
    arr.state.down.add("radarr:history/failed");
    expect(await choose()).toMatchObject({ ok: true, message: "The new release is on its way. The old release couldn’t be blocked." });
    expect(await log()).toContain("Admin: Block release radarr The Matrix: The.Matrix.1999.1080p-OLD false");
  });

  it("doesn't block a second time", async () => {
    arr.state.history.radarr.unshift({ ...grabbed(12, "OLD", "x"), eventType: "downloadFailed" });
    expect(await choose()).toMatchObject({ ok: true, message: expect.stringContaining("already blocked") });
    expect(blocks()).toEqual([]);
  });

  it.each([
    [false, false, "Rss", false],
    [true, false, "Rss", true],
    [true, false, "InteractiveSearch", false],
    [true, true, "InteractiveSearch", true],
  ])("with redownload %s, from manual searches %s and a %s grab: says they may search: %s", async (auto, manual, source, said) => {
    arr.state.config = { autoRedownloadFailed: auto, autoRedownloadFailedFromInteractiveSearch: manual };
    arr.state.history.radarr[1].data = { releaseSource: source };
    const result = (await choose()) as { message: string };
    expect(result.message.includes("may also look")).toBe(said);
    expect(arr.state.calls.filter((c) => c.includes("config/")).every((c) => c.startsWith("GET"))).toBe(true);
  });

  it("says they may search when the settings can't be read, and names no hidden service", async () => {
    arr.state.down.add("radarr:config/downloadclient");
    as("helper");
    access.hidden = ["radarr"];
    const result = (await choose()) as { message: string };
    expect(result.message).toContain("The library may also look for a release itself.");
    expect(result.message).not.toContain("Radarr");
  });
});

describe("series", () => {
  const pack = () => {
    arr.state.history.sonarr = [
      ...[1, 2, 3].map((n) => imported(30 + n, "PACK", 200 + n, { episodeId: 100 + n })),
      ...[1, 2, 3].map((n) => grabbed(20 + n, "PACK", "Thrones.S02-PACK", { episodeId: 100 + n })),
    ];
    arr.state.onGrab = () => [grabbed(40, "NEW", NEW_NAME, { episodeId: 102, date: iso() })];
  };

  it("blocks nothing when one episode of a season pack is faulty", async () => {
    series(2, 2);
    pack();
    const result = await choose(8, "kind=series&id=79201&season=2&episode=2");
    expect(result).toMatchObject({ ok: true, message: expect.stringContaining("came in a pack with other episodes, so nothing was blocked") });
    expect((result as { message: string }).message).toContain("Sonarr might search for every episode");
    expect(blocks()).toEqual([]);
  });

  it("blocks the pack when the whole season is reported", async () => {
    series(2, 0);
    pack();
    expect(await choose(8, "kind=series&id=79201&season=2")).toMatchObject({ ok: true });
    expect(blocks()).toEqual(["POST sonarr:history/failed/23"]);
  });

  it("blocks nothing when the season came from several releases", async () => {
    series(2, 0);
    pack();
    arr.state.history.sonarr[0] = imported(31, "OTHER", 201, { episodeId: 101 });
    expect(await choose(8, "kind=series&id=79201&season=2")).toMatchObject({ message: expect.stringContaining("several releases") });
    expect(blocks()).toEqual([]);
  });

  it("blocks the episode's own release, also when it is a double episode", async () => {
    series(2, 2);
    arr.state.episodes[2].episodeFileId = 202;
    arr.state.history.sonarr = [
      imported(31, "PAIR", 202, { episodeId: 102 }),
      grabbed(22, "PAIR", "Thrones.S02E02E03", { episodeId: 102 }),
      grabbed(23, "PAIR", "Thrones.S02E02E03", { episodeId: 103 }),
    ];
    await choose(8, "kind=series&id=79201&season=2&episode=2");
    expect(blocks()).toEqual(["POST sonarr:history/failed/23"]);
  });

  it("refuses a search for something else, and a report about the whole series", async () => {
    series(2, 2);
    pack();
    expect(await choose(8, "kind=series&id=79201&season=2&episode=3")).toMatchObject({ ok: false, message: expect.stringContaining("something else") });
    stub.state.issues[0].problemSeason = 0;
    expect(await choose(8, "kind=series&id=79201&season=2")).toMatchObject({ ok: false, message: "This report doesn’t say which file to replace." });
    expect(arr.state.calls).not.toContain("POST sonarr:release");
  });
});

describe("who may choose", () => {
  beforeEach(() => void movie());

  it.each([
    ["approvals write", { approvals: "read", library: "write" }],
    ["library write", { approvals: "write", library: "read" }],
    ["approvals at all", { library: "write" }],
    ["library at all", { approvals: "write" }],
  ] as [string, Partial<SectionLevels>][])("refuses without %s", async (_, levels) => {
    as("admin");
    const searchId = await searchFor(MOVIE);
    arr.state.calls = [];
    as("helper", levels);
    expect(await replaceReportRelease(7, { searchId, index: 0 })).toEqual({ ok: false, message: "You don't have permission to choose a release for a report." });
    expect(arr.state.calls).toEqual([]);
    expect(stub.state.reads).toEqual([]);
  });

  it("says when the report or the search is gone or closed", async () => {
    expect(await replaceReportRelease(0, {})).toMatchObject({ ok: false, message: "That report can’t be found." });
    expect(await replaceReportRelease(7, {})).toMatchObject({ ok: false, message: "That release can't be grabbed." });
    expect(await replaceReportRelease(7, { searchId: "nope", index: 0 })).toMatchObject({ ok: false, searchAgain: true });
    expect(await replaceReportRelease(99, { searchId: "nope", index: 0 })).toMatchObject({ ok: false });
    stub.state.issues[0].status = 2;
    expect(await replaceReportRelease(7, { searchId: "nope", index: 0 })).toMatchObject({ message: "Someone else has already closed this report." });
    services.on = [];
    expect(await replaceReportRelease(7, {})).toMatchObject({ message: "Reports aren’t set up." });
  });
});

describe("how the download is going", () => {
  const record = (over: object = {}) => ({ id: 77, downloadId: "new", status: "downloading", trackedDownloadState: "downloading", ...over });
  beforeEach(async () => {
    movie();
    await choose();
  });

  it("is on its way, then replaced only once that very download was imported", async () => {
    arr.state.queue.radarr = [record()];
    expect(await replacement()).toMatchObject({ state: "coming", notes: ["The old release is blocked, so it isn’t chosen again.", "Radarr may also look for a release itself."] });
    arr.state.queue.radarr = [];
    arr.state.history.radarr.unshift(imported(21, "SOMEONE-ELSE", 41));
    expect((await replacement())!.state).toBe("coming");
    arr.state.history.radarr.unshift(imported(22, "NEW", 42));
    expect((await replacement())!.state).toBe("replaced");
    // Known from then on.
    arr.state.history.radarr = [];
    expect((await replacement())!.state).toBe("replaced");
  });

  it("links a download that was refused for its score to the import dialog", async () => {
    arr.state.queue.radarr = [
      record({ status: "completed", trackedDownloadState: "importPending", statusMessages: [{ messages: ["Not a Custom Format upgrade for existing movie file(s)."] }] }),
    ];
    as("admin", { ...BOTH, downloads: "write" });
    expect(await replacement()).toMatchObject({ state: "refused", importHref: "/downloads?import=radarr:77" });
    as("admin", BOTH);
    expect((await replacement())!.importHref).toBeUndefined();
  });

  it("says a failed download failed", async () => {
    arr.state.queue.radarr = [record({ status: "failed" })];
    expect((await replacement())!.state).toBe("failed");
    arr.state.queue.radarr = [];
    arr.state.history.radarr.unshift({ ...grabbed(23, "NEW", "x"), eventType: "downloadFailed" });
    expect((await replacement())!.state).toBe("failed");
  });

  it("takes a download that is nowhere for failed after a while", async () => {
    expect((await replacement())!.state).toBe("coming");
    tick(GONE_AFTER_MS + 1000);
    expect((await replacement())!.state).toBe("failed");
  });

  it("says nothing new while a service can't be read", async () => {
    arr.state.queue.radarr = [record()];
    expect((await replacement())!.state).toBe("coming");
    tick(GONE_AFTER_MS + 1000);
    for (const down of ["radarr:queue", "radarr:history/movie"]) {
      arr.state.down = new Set([down]);
      arr.state.queue.radarr = [];
      expect((await replacement())!.state).toBe("coming");
    }
  });

  it("forgets the link when the report is closed here, and tells the reporter once", async () => {
    notify.mockClear();
    await requestsJob.run(new AbortController().signal);
    tick();
    as("helper");
    expect(await closeReport(7)).toEqual({ ok: true, message: "Report closed" });
    expect((await readLinks()).size).toBe(0);
    for (let i = 0; i < 2; i++) {
      tick();
      await requestsJob.run(new AbortController().signal);
    }
    expect(notify.mock.calls.map(([m]) => [m.userIds, m.title])).toEqual([[["friend"], "Your report about The Matrix was closed"]]);
  });

  it("forgets the link of a report closed or deleted elsewhere", async () => {
    await requestsJob.run(new AbortController().signal);
    stub.close(stub.state.issues[0], 1);
    tick();
    await requestsJob.run(new AbortController().signal);
    expect((await readLinks()).size).toBe(0);
  });
});

describe("the links", () => {
  it("are found again when the grab shows in the history only later", async () => {
    movie();
    arr.state.onGrab = null;
    await choose();
    expect((await readLinks()).get(7)!.downloadId).toBeUndefined();
    expect((await replacement())!.state).toBe("coming");
    arr.state.history.radarr.unshift(grabbed(20, "NEW", NEW_NAME, { date: iso() }), imported(21, "NEW", 41));
    expect((await replacement())!.state).toBe("replaced");
    expect((await readLinks()).get(7)!.downloadId).toBe("NEW");
  });

  it("are only so many", async () => {
    const link = (at: number): ReplaceLink => ({ at, service: "radarr", recordId: 1, episodeIds: [], title: "t", block: "blocked", mayAlsoSearch: false });
    for (let i = 1; i <= MAX_LINKS; i++) await marks().set(`x:${i}`, link(i));
    await saveLink(MAX_LINKS + 1, link(MAX_LINKS + 1));
    const kept = await readLinks();
    expect(kept.size).toBe(MAX_LINKS);
    expect(kept.has(1)).toBe(false);
  });
});
