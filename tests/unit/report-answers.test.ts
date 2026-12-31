// The real report actions, inbox route and job against a real database, with only fetch, the
// stored credentials, the session and the sending stubbed.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { rmSync } from "node:fs";

const databaseUrl = vi.hoisted(() => {
  const url = `file:${process.env.TMPDIR ?? "/tmp"}/aerie-reports-${process.pid}-${Date.now()}.db`;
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
const notify = vi.hoisted(() => vi.fn());
vi.mock("@/lib/notifications/send", () => ({ notify }));
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn(async () => session.user) }));
vi.mock("@/auth", () => ({ auth: vi.fn(async () => (session.user ? { user: session.user } : null)) }));

import { NextRequest } from "next/server";
import { GET } from "@/app/api/issues/inbox/route";
import { answerReport, closeReport, reopenReport } from "@/app/(portal)/requests/report-answer-actions";
import { reportProblem } from "@/app/(portal)/requests/report-actions";
import { requestsJob } from "@/lib/background/requests";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { clearEnrichCache } from "@/lib/integrations/clients";
import { getMyReports } from "@/lib/issues/reports";
import { MAX_ANSWER, type InboxReports } from "@/lib/issues/types";
import { overseerrStub } from "./overseerrIssuesStub";

const START = new Date("2026-10-15T10:00:00Z").getTime();
const MIN = 60_000;

const PEOPLE = {
  admin: { id: "admin", name: "Admin", email: "admin@example.test", role: "admin", groups: [] as string[] },
  friend: { id: "friend", name: "Fran", email: "friend@example.test", role: "user", groups: ["r-friends"] },
  helper: { id: "helper", name: "Hal", email: "helper@example.test", role: "user", groups: ["r-helpers"] },
  reader: { id: "reader", name: "Rea", email: "reader@example.test", role: "user", groups: ["r-readers"] },
};
const LEVELS: Record<keyof typeof PEOPLE, Partial<SectionLevels>> = {
  admin: { requests: "write", approvals: "write", library: "write" },
  friend: { requests: "write" },
  helper: { approvals: "write" },
  reader: { approvals: "read" },
};
const as = (who: keyof typeof PEOPLE | null) => {
  session.user = who ? { ...PEOPLE[who], levels: { ...NO_LEVELS, ...LEVELS[who] } } : null;
};

let stub = overseerrStub();
let now = START;
const tick = (minutes = 1) => {
  now += minutes * MIN;
  vi.setSystemTime(now);
  clearTtlCache();
};
const run = () => requestsJob.run(new AbortController().signal);
const later = async () => {
  tick();
  await run();
};
const sent = () => notify.mock.calls.map(([m]) => ({ to: [...m.userIds].sort(), kind: m.kind, title: m.title, body: m.body, url: m.url }));
const inbox = async (query = "") => {
  const res = await GET(new NextRequest(`http://aerie.test/api/issues/inbox${query}`));
  return { status: res.status, body: (await res.json()) as InboxReports };
};
const log = async () => (await db.select().from(schema.actionLog)).map((r) => `${r.userName}: ${r.action} ${r.target} ${r.ok}`);

beforeAll(async () => {
  await ensureDb();
  await db.insert(schema.groups).values([{ name: "r-friends" }, { name: "r-helpers" }, { name: "r-readers" }]).onConflictDoNothing();
  await db.insert(schema.sectionPermissions).values([
    { groupName: "r-friends", section: "requests", level: "write" },
    { groupName: "r-helpers", section: "approvals", level: "write" },
    { groupName: "r-readers", section: "approvals", level: "read" },
  ]);
  await db.insert(schema.users).values(Object.values(PEOPLE).map((p) => ({ ...p, createdAt: new Date(START) })));
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  now = START;
  vi.setSystemTime(now);
  clearTtlCache();
  clearEnrichCache();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  stub = overseerrStub();
  vi.stubGlobal("fetch", vi.fn(stub.handle));
  services.on = ["overseerr", "radarr", "sonarr"];
  await db.delete(schema.backgroundState);
  await db.delete(schema.actionLog);
  notify.mockReset().mockResolvedValue({ sent: 1, removed: 0, failed: 0, skipped: 0 });
  as("helper");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(() => rmSync(databaseUrl.replace("file:", ""), { force: true }));

describe("the whole way", () => {
  it("a friend reports, a helper answers and closes, and the friend hears of it once", async () => {
    await run();
    tick();
    as("friend");
    expect(await reportProblem({ kind: "movie", tmdbId: 603, type: "sound", note: "Only Italian for me." })).toMatchObject({ ok: true });
    await later();
    await later();
    expect(sent()).toEqual([
      { to: ["admin", "helper"], kind: "approvals", title: "Fran reported a problem with The Matrix", body: "Sound or language. Only Italian for me.", url: `/requests?report=${stub.state.issues[0].id}` },
    ]);
    notify.mockClear();

    as("helper");
    const [report] = (await inbox()).body.reports;
    expect(report).toMatchObject({ title: "The Matrix", reporterName: "Fran", finding: "Only Italian sound", state: "open", note: "Only Italian for me." });
    expect(report.facts).toEqual({
      quality: "Bluray-1080p", sizeBytes: 8 * 1024 ** 3, audioLanguages: ["Italian"], sharedLanguages: ["Italian"], picture: "SDR", subtitles: ["English"],
    });
    expect(report.art).not.toContain("overseerr");

    expect(await closeReport(report.id, "  A better one is on its way.  ")).toEqual({ ok: true, message: "Answered and closed" });
    await later();
    await later();
    expect(sent()).toEqual([
      { to: ["friend"], kind: "requests", title: "Your report about The Matrix was closed", body: "A better one is on its way.", url: "/requests?view=yours" },
    ]);
    // Hal's account may not touch another's report in Overseerr: sent with the key, recorded as Hal's.
    expect(stub.state.writes.map((w) => [w.path, w.as])).toEqual([["issue", 2], [`issue/${report.id}/comment`, 1], [`issue/${report.id}/resolved`, 1]]);
    expect(await log()).toContain("Hal: Answer report The Matrix true");
    expect(await log()).toContain("Hal: Close report The Matrix true");

    as("friend");
    const mine = await getMyReports(session.user as never);
    expect(mine.reports[0]).toMatchObject({ state: "resolved", answers: [{ who: "answer", message: "A better one is on its way." }] });
  });

  it("logs the number for a title nobody has read, and still sends the answer", async () => {
    stub.add(7, 2);
    expect(await answerReport(7, "Looking.", "open")).toMatchObject({ ok: true });
    expect(await reopenReport(7)).toMatchObject({ ok: false });
    expect(await closeReport(7)).toMatchObject({ ok: true });
    expect(await reopenReport(7)).toMatchObject({ ok: true });
    expect(await log()).toEqual(["Hal: Answer report report 7 true", "Hal: Close report report 7 true", "Hal: Reopen report report 7 true"]);
  });

  it("answers as the person's own account where Overseerr allows it", async () => {
    stub.state.managers.add(3);
    const issue = stub.add(7, 2);
    await answerReport(7, "Looking.", "open");
    expect(stub.state.writes).toEqual([{ path: "issue/7/comment", as: 3, message: "Looking." }]);
    expect(issue.comments).toHaveLength(2);
    expect((await inbox()).body.reports[0].answers).toMatchObject([{ who: "you" }]);
  });
});

describe("who may do what", () => {
  beforeEach(() => void stub.add(7, 2));

  it("lets `approvals` read see the reports and change nothing", async () => {
    as("reader");
    expect((await inbox()).body.reports).toHaveLength(1);
    for (const result of [await answerReport(7, "Hi", "open"), await closeReport(7), await reopenReport(7)]) {
      expect(result).toEqual({ ok: false, message: "You don't have permission to answer reports." });
    }
    expect(stub.state.writes).toEqual([]);
  });

  it("shows nothing without `approvals` read, or without a session", async () => {
    as("friend");
    expect((await inbox()).status).toBe(403);
    as(null);
    expect((await inbox()).status).toBe(401);
    expect(stub.state.reads).toEqual([]);
  });
});

describe("the actions", () => {
  beforeEach(() => void stub.add(7, 2));

  it("refuses an empty or too long answer, and a number that isn't one", async () => {
    expect(await answerReport(7, "   ", "open")).toMatchObject({ ok: false, message: "Please write an answer." });
    expect(await answerReport(7, "x".repeat(MAX_ANSWER + 1), "open")).toMatchObject({ ok: false, message: `Please keep the answer under ${MAX_ANSWER} characters.` });
    expect(await answerReport(7, 4 as never, "open")).toMatchObject({ ok: false });
    expect(await closeReport(7, "x".repeat(MAX_ANSWER + 1))).toMatchObject({ ok: false });
    expect(await closeReport("7/resolved" as never)).toEqual({ ok: false, message: "That report can’t be found." });
    expect(stub.state.writes).toEqual([]);
  });

  it("closes and opens again, and says so when someone was faster", async () => {
    expect(await closeReport(7)).toEqual({ ok: true, message: "Report closed" });
    expect(await closeReport(7)).toEqual({ ok: false, changed: true, message: "Someone else has already closed this report." });
    expect(await answerReport(7, "Late", "open")).toMatchObject({ ok: false, changed: true });
    expect(await closeReport(7, "Late")).toMatchObject({ ok: false, changed: true });
    // Seen closed, so an answer to it is meant.
    expect(await answerReport(7, "One more thing", "resolved")).toEqual({ ok: true, message: "Answer sent" });
    expect(await reopenReport(7)).toEqual({ ok: true, message: "Report opened again" });
    expect(await reopenReport(7)).toEqual({ ok: false, changed: true, message: "This report is already open again." });
    expect(stub.state.writes.map((w) => w.path)).toEqual(["issue/7/resolved", "issue/7/comment", "issue/7/open"]);
  });

  it("says a report that is gone no longer exists", async () => {
    expect(await closeReport(99)).toEqual({ ok: false, changed: true, message: "This report no longer exists." });
  });

  it("sends an answer once when closing failed and is tried again", async () => {
    stub.state.down.add("issue/7/resolved");
    expect(await closeReport(7, "Fixed it.")).toEqual({
      ok: false,
      answered: true,
      changed: true,
      message: "Your answer was sent, but the report couldn’t be closed. Try closing it again.",
    });
    stub.state.down.clear();
    expect(await closeReport(7, "Fixed it.")).toEqual({ ok: true, message: "Answered and closed" });
    expect(stub.state.writes.filter((w) => w.path.endsWith("comment"))).toHaveLength(1);
  });

  it("gives plain words for a failure, and the reason only to an admin", async () => {
    stub.state.down.add("issue/7/comment");
    expect(await answerReport(7, "Hi", "open")).toEqual({ ok: false, message: "That didn’t work. Please try again." });
    expect(await closeReport(7, "Hi")).toEqual({ ok: false, message: "That didn’t work. Please try again." });
    as("admin");
    expect((await answerReport(7, "Hi", "open")).message).toContain("HTTP 500");
    expect(await log()).toContain("Hal: Answer report report 7 false");
  });

  it("works for a title that no longer exists", async () => {
    stub.state.titlesGone = true;
    const [report] = (await inbox()).body.reports;
    expect(report).toMatchObject({ title: "A movie", note: "Only Italian for me." });
    expect(report.facts).toBeUndefined();
    expect(report.finding).toBeUndefined();
    expect(await closeReport(7, "It is gone.")).toMatchObject({ ok: true });
  });

  it("says reports are off without Overseerr", async () => {
    services.on = [];
    expect(await closeReport(7)).toEqual({ ok: false, message: "Reports aren’t set up." });
    expect((await inbox()).body).toEqual({ reports: [], ok: true });
  });
});

describe("the list", () => {
  it("says it couldn't be read", async () => {
    stub.state.down.add("overseerr");
    expect((await inbox()).body).toEqual({ reports: [], ok: false });
  });

  it("keeps the others when one can't be read", async () => {
    stub.add(7, 2);
    stub.add(8, 2);
    stub.state.down.add("issue/8");
    expect((await inbox()).body.reports.map((r) => r.id)).toEqual([7]);
    stub.state.down.add("issue/7");
    clearTtlCache();
    expect((await inbox()).body.ok).toBe(false);
  });

  it("holds those closed this week, and an older one a link names", async () => {
    stub.add(5, 2, { status: 2, updatedAt: new Date(START - 30 * 86_400_000).toISOString() });
    stub.add(6, 2, { status: 2 });
    stub.add(7, 2);
    expect((await inbox()).body.reports.map((r) => r.id)).toEqual([7, 6]);
    expect((await inbox("?report=5")).body.reports.map((r) => r.id)).toEqual([7, 6, 5]);
    expect((await inbox("?report=404")).body.reports.map((r) => r.id)).toEqual([7, 6]);
    expect((await inbox("?report=x")).body.ok).toBe(true);
  });

  it.each([
    ["an episode reads its own file", { problemSeason: 1, problemEpisode: 2 }, "Only Italian sound"],
    ["an episode with two languages says nothing", { problemSeason: 1, problemEpisode: 1 }, undefined],
    ["a season reads its files", { problemSeason: 1 }, "Only Italian sound"],
    ["a series with different sound says nothing", {}, undefined],
  ])("%s", async (_name, where, finding) => {
    stub.add(7, 2, { ...where, media: { id: 600, tmdbId: 1399, mediaType: "tv", tvdbId: 79201 } });
    const [report] = (await inbox()).body.reports;
    expect(report.title).toBe("Thrones");
    expect(report.finding).toBe(finding);
  });

  it("says there are no subtitles only when nothing has any", async () => {
    stub.state.subtitles = "";
    stub.add(7, 2, { issueType: 3 });
    expect((await inbox()).body.reports[0]).toMatchObject({ finding: "No subtitles", facts: { subtitles: [] } });

    // A file beside the video counts.
    clearTtlCache();
    services.on.push("bazarr");
    stub.state.bazarrSubtitles = [{ code2: "de", name: "German" }];
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("http://radarr") && url.includes("tmdbId")) return new Response(JSON.stringify([{ id: 4, title: "The Matrix", movieFile: { mediaInfo: { subtitles: "" } } }]));
      return stub.handle(url, init);
    });
    expect((await inbox()).body.reports[0]).toMatchObject({ facts: { subtitles: ["German"] } });
    expect((await inbox()).body.reports[0].finding).toBeUndefined();

    // Bazarr not answering: "none" would be a guess.
    clearTtlCache();
    stub.state.down.add("bazarr");
    const [unread] = (await inbox()).body.reports;
    expect(unread.finding).toBeUndefined();
  });

  it("names no sound when a file of the season has no media information", async () => {
    stub.add(7, 2, { problemSeason: 1, media: { id: 600, tmdbId: 1399, mediaType: "tv", tvdbId: 79201 } });
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("episodefile")) return new Response(JSON.stringify([{ seasonNumber: 1, mediaInfo: { audioLanguages: "ita" } }, { seasonNumber: 1 }]));
      return stub.handle(url, init);
    });
    const [report] = (await inbox()).body.reports;
    expect(report.facts?.audioLanguages).toEqual([]);
    expect(report.finding).toBeUndefined();
  });

  it("names a season's picture and sound only where every file agrees", async () => {
    stub.add(7, 2, { problemSeason: 1, media: { id: 600, tmdbId: 1399, mediaType: "tv", tvdbId: 79201 } });
    const file = (audioLanguages: string, audioCodec: string) => ({ seasonNumber: 1, mediaInfo: { audioLanguages, audioCodec, audioChannels: 5.1, videoDynamicRangeType: "HDR10" } });
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("episodefile")) return new Response(JSON.stringify([file("eng/ger", "DTS"), file("ger", "EAC3")]));
      return stub.handle(url, init);
    });
    const [report] = (await inbox()).body.reports;
    expect(report.facts).toMatchObject({ picture: "HDR10", sharedLanguages: ["German"], audioLanguages: ["English", "German"] });
    expect(report.facts?.sound).toBeUndefined();
  });

  it("claims nothing without media information or when Radarr is away", async () => {
    stub.add(7, 2);
    stub.state.down.add("radarr");
    const [report] = (await inbox()).body.reports;
    expect(report.facts).toBeUndefined();
    expect(report.finding).toBeUndefined();
  });
});

describe("the messages", () => {
  const started = async () => {
    await run();
    tick();
  };

  it("only records on the first run", async () => {
    stub.add(5, 2, { status: 2 });
    stub.add(6, 2);
    await run();
    await later();
    expect(notify).not.toHaveBeenCalled();
  });

  it("finds an answer made in Overseerr, which leaves the report's date alone", async () => {
    const older = [stub.add(3, 2), stub.add(4, 2), stub.add(5, 2), stub.add(6, 2)];
    await started();
    await later();
    stub.say(older[2], 1, "On it.");
    await later();
    expect(sent()).toEqual([{ to: ["friend"], kind: "requests", title: "An answer about The Matrix", body: "On it.", url: "/requests?view=yours" }]);
    await later();
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("tells each closing, and nothing of the reporter's own", async () => {
    const issue = stub.add(7, 2);
    await started();
    stub.close(issue, 1);
    await later();
    stub.close(issue, 1, 1);
    await later();
    stub.close(issue, 1);
    await later();
    expect(sent().map((m) => m.title)).toEqual(["Your report about The Matrix was closed", "Your report about The Matrix was closed"]);
    notify.mockClear();
    stub.close(issue, 2, 1);
    await later();
    stub.say(issue, 2, "Works now.");
    stub.close(issue, 2);
    await later();
    expect(notify).not.toHaveBeenCalled();
  });

  it("tells nobody of their own doing through Aerie, also where Overseerr names the key's owner", async () => {
    // Account 1 is the admin's own: what others send with the key carries that name.
    stub.add(7, 1, { note: "Broken." });
    await started();
    as("helper");
    await closeReport(7, "Have a look.");
    await later();
    expect(sent()).toMatchObject([{ to: ["admin"], title: "Your report about The Matrix was closed", body: "Have a look." }]);
    notify.mockClear();
    stub.add(8, 1);
    await later();
    notify.mockClear();
    as("admin");
    await answerReport(8, "Never mind.", "open");
    await closeReport(8);
    await later();
    expect(notify).not.toHaveBeenCalled();
    expect((await getMyReports(session.user as never)).reports.find((r) => r.id === 8)?.answers).toMatchObject([{ who: "you" }]);
  });

  it("announces a report by someone without a portal user, and tells nobody else", async () => {
    await started();
    const issue = stub.add(7, 9);
    await later();
    stub.close(issue, 1);
    await later();
    expect(sent().map((m) => [m.to, m.title])).toEqual([[["admin", "helper"], "Account 9 reported a problem with The Matrix"]]);
  });

  it("knows the reporter closed an older report that only a resolved list still names", async () => {
    const issue = stub.add(7, 2);
    await started();
    // Out of the newest page: the job reads it on its own.
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("filter=all")) return new Response(JSON.stringify({ results: [] }));
      return stub.handle(url, init);
    });
    stub.close(issue, 2);
    await later();
    expect(notify).not.toHaveBeenCalled();
  });

  it("tells of a report whose title can't be resolved", async () => {
    await started();
    stub.state.titlesGone = true;
    stub.add(7, 2);
    await later();
    expect(sent().map((m) => m.title)).toEqual(["Fran reported a problem with a movie"]);
  });

  it("keeps who answered for as long as the report is there, and drops it with the report", async () => {
    const issue = stub.add(7, 2);
    await started();
    await answerReport(7, "Looking.", "open");
    const marks = async () => (await db.select().from(schema.backgroundState)).filter((r) => r.key.startsWith("reports:a:7:"));
    tick(40 * 24 * 60);
    await run();
    expect(await marks()).toHaveLength(1);
    stub.state.issues = stub.state.issues.filter((i) => i !== issue);
    // No longer listed: read on its own, found gone.
    await later();
    expect(await marks()).toHaveLength(0);
  });

  it("drops a closed report's marks only once Overseerr no longer has it", async () => {
    const kept = stub.add(7, 2);
    const deleted = stub.add(8, 2);
    await started();
    for (const id of [7, 8]) await closeReport(id, "Done.");
    await later();
    // Both drop out of the list; one is deleted as well.
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("filter=all")) return new Response(JSON.stringify({ results: [] }));
      return stub.handle(url, init);
    });
    stub.state.issues = stub.state.issues.filter((i) => i !== deleted);
    tick(40 * 24 * 60);
    await run();
    const keys = (await db.select().from(schema.backgroundState)).map((r) => r.key).filter((k) => /^reports:[ar]:/.test(k));
    expect(keys).toEqual([expect.stringMatching(new RegExp(`^reports:a:${kept.id}:`))]);
  });

  it("waits for the closing that is on its way, so one message tells both", async () => {
    const issue = stub.add(7, 2);
    await started();
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      if (String(input).endsWith("/7/resolved")) await run();
      return stub.handle(String(input), init);
    });
    tick();
    await closeReport(7, "Done.");
    expect(notify).not.toHaveBeenCalled();
    await later();
    expect(sent()).toHaveLength(1);
    expect(issue.status).toBe(2);
  });

  it("tries again when nothing could be sent, and says nothing twice after a restart", async () => {
    await started();
    stub.add(7, 2);
    notify.mockRejectedValueOnce(new Error("no database"));
    await later();
    await later();
    expect(notify).toHaveBeenCalledTimes(2);
    vi.resetModules();
    const { requestsJob: restarted } = await import("@/lib/background/requests");
    tick();
    await restarted.run(new AbortController().signal);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("still tells about reports when the requests can't be read, and the other way round", async () => {
    await started();
    stub.add(7, 2);
    stub.state.down.add("request");
    tick();
    await expect(run()).rejects.toThrow();
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("forgets a deleted report", async () => {
    const issue = stub.add(7, 2);
    await started();
    stub.state.issues = stub.state.issues.filter((i) => i !== issue);
    await later();
    expect((await db.select().from(schema.backgroundState)).map((r) => r.key)).not.toContain("reports:r:7");
  });
});
