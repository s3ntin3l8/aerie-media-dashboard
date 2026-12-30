// The real reportProblem() and getReportOptions() against the real Overseerr client, with only fetch
// and storage stubbed: whose name a report carries, what is sent, and that nobody sees another's.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mockEnv } from "./clientsMocks";

const linkRows = vi.fn(async (): Promise<{ id: string }[]> => []);
const logged = vi.hoisted(() => vi.fn());
vi.mock("@/lib/env", () => mockEnv());
vi.mock("@/lib/db/client", () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: () => linkRows() }) }) }),
    insert: () => ({ values: async (row: unknown) => logged(row) }),
    delete: () => ({ where: async () => undefined }),
  },
  schema: { accountLinks: {}, actionLog: { id: "id" } },
}));
vi.mock("@/lib/db/bootstrap", () => ({ ensureDb: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceSecret: vi.fn(async () => "key"),
  getServiceConfigs: vi.fn(async () => []),
  getServiceCredentials: vi.fn(async () => ({ baseUrl: "http://overseerr:5055", apiKey: "key", insecureTls: false })),
  getDeploymentSetting: vi.fn(),
}));
vi.mock("@/lib/media/title", () => ({ getSeriesTitle: vi.fn(async (id: number) => (id === 79201 ? { tmdbId: 1399 } : null)) }));

import { getSessionUser } from "@/lib/session";
import { getServiceSecret } from "@/lib/integrations/registry";
import { NO_LEVELS } from "@/lib/auth/sections";
import { DEFAULT_SECTION_LEVELS } from "@/lib/db/defaults";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { getReportOptions, reportProblem } from "@/app/(portal)/requests/report-actions";
import { getMyReports } from "@/lib/issues/reports";

const member = { id: "m", email: "member@x", name: "Member", role: "user", levels: DEFAULT_SECTION_LEVELS.friends } as never;

interface Issue {
  id: number;
  issueType: number;
  status: number;
  problemSeason: number;
  problemEpisode: number;
  createdBy: { id: number; displayName: string };
  media: { id: number; tmdbId: number; mediaType: "movie" | "tv"; tvdbId?: number };
  comments: { id: number; message: string; user: { id: number; displayName: string } }[];
}

const me = { id: 7, displayName: "Me" };
const other = { id: 8, displayName: "Somebody Else" };
const issue = (id: number, over: Partial<Issue> = {}): Issue => ({
  id, issueType: 2, status: 1, problemSeason: 0, problemEpisode: 0, createdBy: me,
  media: { id: 500, tmdbId: 603, mediaType: "movie" },
  comments: [{ id: id * 10, message: "No sound", user: me }],
  ...over,
});

let issues: Issue[];
let posts: { headers: Record<string, string>; body: Record<string, unknown> }[];
let postStatus: number;
let movieMediaInfo: { id: number } | undefined;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

async function upstream(input: string, init?: RequestInit): Promise<Response> {
  const url = new URL(input);
  const path = url.pathname.replace("/api/v1/", "");
  if (path === "user") return json({ pageInfo: { results: 2 }, results: [{ id: 7, email: "member@x" }, { id: 8, email: "other@x" }] });
  if (path === "movie/603") return json({ title: "The Matrix", releaseDate: "1999-03-31", posterPath: "/m.jpg", mediaInfo: movieMediaInfo });
  if (path === "tv/1399") {
    return json({ name: "Thrones", mediaInfo: { id: 600 }, externalIds: { tvdbId: 79201 }, seasons: [{ seasonNumber: 0, episodeCount: 3 }, { seasonNumber: 1, episodeCount: 10 }, { seasonNumber: 2, episodeCount: 8 }] });
  }
  if (path === "issue" && init?.method === "POST") {
    const headers = init.headers as Record<string, string>;
    const body = JSON.parse(String(init.body));
    posts.push({ headers, body });
    if (postStatus !== 200) return json({ message: "You do not have permission to access this endpoint" }, postStatus);
    const made = issue(100 + posts.length, {
      issueType: body.issueType, problemSeason: body.problemSeason, problemEpisode: body.problemEpisode,
      media: { id: body.mediaId, tmdbId: body.mediaId === 600 ? 1399 : 603, mediaType: body.mediaId === 600 ? "tv" : "movie" },
      comments: [{ id: 1, message: body.message, user: me }],
    });
    issues.unshift(made);
    return json(made);
  }
  if (path === "issue") {
    // Like Overseerr, which refuses what its API description doesn't list.
    if ([...url.searchParams.keys()].some((k) => !["take", "skip", "sort", "filter", "requestedBy"].includes(k))) return json({ message: "Unknown query parameter" }, 400);
    const rows = issues.filter((i) => (url.searchParams.get("filter") === "open" ? i.status === 1 : true));
    const skip = Number(url.searchParams.get("skip"));
    const page = rows.slice(skip, skip + Number(url.searchParams.get("take")));
    return json({ pageInfo: { results: rows.length }, results: page.map(({ comments: _c, ...i }) => i) });
  }
  const one = /^issue\/(\d+)$/.exec(path);
  if (one) return json(issues.find((i) => i.id === Number(one[1])) ?? {}, issues.some((i) => i.id === Number(one[1])) ? 200 : 500);
  return json({}, 404);
}

beforeEach(() => {
  clearTtlCache();
  issues = [];
  posts = [];
  postStatus = 200;
  movieMediaInfo = { id: 500 };
  linkRows.mockResolvedValue([]);
  logged.mockClear();
  vi.mocked(getServiceSecret).mockResolvedValue("key");
  vi.mocked(getSessionUser).mockResolvedValue(member);
  vi.stubGlobal("fetch", vi.fn(upstream));
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

const movie = { kind: "movie" as const, tmdbId: 603, type: "subtitles" as const, note: "" };

describe("reportProblem", () => {
  it("reports a movie as the person, with a plain sentence for an empty note", async () => {
    expect(await reportProblem(movie)).toEqual({ ok: true, message: "Sent. You can follow it on your Requests page." });
    expect(posts).toHaveLength(1);
    expect(posts[0].headers["X-API-User"]).toBe("7");
    expect(posts[0].body).toEqual({ issueType: 3, message: "There is a problem with the subtitles.", mediaId: 500, problemSeason: 0, problemEpisode: 0 });
    expect(logged).toHaveBeenCalledWith(expect.objectContaining({ action: "Report problem", serviceId: "overseerr", target: "The Matrix", ok: true }));
  });

  it("reports an episode of a series known only by its TVDB id", async () => {
    const result = await reportProblem({ kind: "series", tvdbId: 79201, type: "sound", note: "  Only Italian  ", season: 2, episode: 3 });
    expect(result.ok).toBe(true);
    expect(posts[0].body).toEqual({ issueType: 2, message: "Only Italian", mediaId: 600, problemSeason: 2, problemEpisode: 3 });
    expect(logged).toHaveBeenCalledWith(expect.objectContaining({ target: "Thrones, Season 2, episode 3" }));
  });

  it("checks the season and episode", async () => {
    for (const [season, episode] of [[undefined, 1], [0, 1], [3, 1], [2, 9], [2, 0], [2, 1.5], [2, undefined]]) {
      const result = await reportProblem({ kind: "series", tmdbId: 1399, type: "sound", note: "", season, episode });
      expect(result).toEqual({ ok: false, message: "Please choose a season and an episode." });
    }
    expect(posts).toHaveLength(0);
  });

  it("shows the open report instead of making a second one", async () => {
    issues = [issue(1, { comments: [{ id: 1, message: "No sound", user: me }, { id: 2, message: "Fixed tonight", user: other }] })];
    const result = await reportProblem(movie);
    expect(result).toMatchObject({ ok: false, report: { id: 1, note: "No sound", answers: [{ who: "answer", message: "Fixed tonight" }] } });
    expect(JSON.stringify(result)).not.toContain("Somebody");
    expect(posts).toHaveLength(0);
  });

  it("allows a new report once the old one is resolved, and for another episode", async () => {
    issues = [issue(1, { status: 2 })];
    expect((await reportProblem(movie)).ok).toBe(true);
    issues = [issue(2, { problemSeason: 2, problemEpisode: 3, media: { id: 600, tmdbId: 1399, mediaType: "tv" } })];
    expect((await reportProblem({ kind: "series", tmdbId: 1399, type: "sound", note: "", season: 2, episode: 4 })).ok).toBe(true);
  });

  it("makes one report when two are sent at once", async () => {
    const results = await Promise.all([reportProblem(movie), reportProblem(movie)]);
    expect(results.map((r) => r.ok).sort()).toEqual([false, true]);
    expect(posts).toHaveLength(1);
  });

  it("ignores someone else's report of the same title", async () => {
    issues = [issue(1, { createdBy: other, comments: [{ id: 1, message: "secret", user: other }] })];
    const options = await getReportOptions({ kind: "movie", tmdbId: 603 });
    expect(options).toEqual({ status: "ready", seasons: [], open: [] });
    expect((await reportProblem(movie)).ok).toBe(true);
  });

  it("offers only the person's own open reports, also those on a later page", async () => {
    const theirs = Array.from({ length: 120 }, (_, n) => issue(200 + n, { createdBy: other, comments: [{ id: 2000 + n, message: "secret", user: other }] }));
    issues = [...theirs, issue(1)];
    const options = await getReportOptions({ kind: "movie", tmdbId: 603 });
    expect(options).toMatchObject({ status: "ready", open: [{ id: 1 }] });
    expect(options.status === "ready" && options.open).toHaveLength(1);
    expect(JSON.stringify(options)).not.toMatch(/secret|Somebody/);
    const mine = await getMyReports(member);
    expect(mine.ok).toBe(true);
    expect(mine.reports.map((r) => r.id)).toEqual([1]);
    expect(JSON.stringify(mine)).not.toMatch(/secret|Somebody/);
  });

  it("sends nothing without a linked account, not even for an admin", async () => {
    vi.mocked(getSessionUser).mockResolvedValue({ id: "a", email: "nobody@x", role: "admin", levels: DEFAULT_SECTION_LEVELS.friends } as never);
    expect(await reportProblem(movie)).toMatchObject({ ok: false, message: expect.stringContaining("No request account is linked") });
    expect(await getReportOptions({ kind: "movie", tmdbId: 603 })).toEqual({ status: "no-account" });
    expect(posts).toHaveLength(0);
  });

  it("asks to try again when the account can't be looked up", async () => {
    linkRows.mockRejectedValue(new Error("db"));
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 500)));
    expect(await reportProblem(movie)).toEqual({ ok: false, message: "Your request account could not be checked. Please try again." });
  });

  it("says so for a title Overseerr has no record of, and for an unknown id", async () => {
    movieMediaInfo = undefined;
    const unknown = { ok: false, message: "This title can’t be reported yet. Please ask the administrator." };
    expect(await reportProblem(movie)).toEqual(unknown);
    expect(await reportProblem({ ...movie, tmdbId: 999 })).toEqual(unknown);
    expect(await reportProblem({ kind: "series", tvdbId: 1, type: "sound", note: "" })).toEqual(unknown);
    expect(await reportProblem({ ...movie, tmdbId: -1 })).toEqual(unknown);
    expect(await reportProblem({ ...movie, kind: "track" as never })).toEqual(unknown);
    expect(posts).toHaveLength(0);
  });

  it("says in plain words when Overseerr refuses the person", async () => {
    postStatus = 403;
    expect(await reportProblem(movie)).toEqual({ ok: false, message: "Your account isn't allowed to report problems in the request system. Please ask the administrator." });
    expect(logged).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));
  });

  it("keeps upstream details from a member and gives them to an admin", async () => {
    postStatus = 500;
    expect(await reportProblem(movie)).toEqual({ ok: false, message: "The report could not be sent. Please try again." });
    vi.mocked(getSessionUser).mockResolvedValue({ id: "m", email: "member@x", role: "admin", levels: DEFAULT_SECTION_LEVELS.friends } as never);
    expect((await reportProblem(movie)).message).toContain("HTTP 500");
  });

  it("refuses without `requests` write, a type, or a note that is too long", async () => {
    expect((await reportProblem({ ...movie, type: "nope" as never })).message).toBe("Please choose what is wrong.");
    expect((await reportProblem({ ...movie, note: 5 as never })).ok).toBe(false);
    expect((await reportProblem({ ...movie, note: "x".repeat(501) })).message).toContain("500");
    vi.mocked(getSessionUser).mockResolvedValue({ id: "m", email: "member@x", role: "user", levels: { ...NO_LEVELS, requests: "read" } } as never);
    expect(await reportProblem(movie)).toEqual({ ok: false, message: "You don't have permission to report problems." });
    expect(await getReportOptions({ kind: "movie", tmdbId: 603 })).toEqual({ status: "failed", message: "You don't have permission to report problems." });
    expect(posts).toHaveLength(0);
  });

  it("says reports aren't set up without Overseerr, and degrades when it is down", async () => {
    vi.mocked(getServiceSecret).mockResolvedValue(null);
    expect(await reportProblem(movie)).toEqual({ ok: false, message: "Reports aren’t set up." });
    vi.mocked(getServiceSecret).mockResolvedValue("key");
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 500)));
    expect((await getReportOptions({ kind: "movie", tmdbId: 603 })).status).toBe("failed");
  });

  it("says it couldn't check when Overseerr fails on the title, and passes on an unexpected permission error", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (url.includes("/movie/") ? json({}, 500) : upstream(url, init))));
    expect(await getReportOptions({ kind: "movie", tmdbId: 603 })).toEqual({ status: "failed", message: "That couldn’t be checked right now. Please try again." });
    vi.mocked(getSessionUser).mockRejectedValueOnce(new Error("no database"));
    await expect(reportProblem(movie)).rejects.toThrow("no database");
  });

  it("sends nothing when the list of reports makes no sense", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (url.includes("/issue?") ? json({}) : upstream(url, init))));
    expect((await reportProblem(movie)).ok).toBe(false);
    expect(posts).toHaveLength(0);
  });

  it("offers the regular seasons of a series", async () => {
    expect(await getReportOptions({ kind: "series", tmdbId: 1399 })).toEqual({ status: "ready", seasons: [{ season: 1, episodes: 10 }, { season: 2, episodes: 8 }], open: [] });
  });
});

describe("getMyReports", () => {
  it("gives only the person's reports, with title, answers and neutral covers", async () => {
    issues = [
      issue(3, { createdBy: other, comments: [{ id: 30, message: "secret", user: other }] }),
      issue(2, { status: 2, problemSeason: 1, problemEpisode: 2, media: { id: 600, tmdbId: 1399, mediaType: "tv" }, comments: [{ id: 20, message: "Bad", user: me }, { id: 21, message: "More", user: me }, { id: 22, message: "Done", user: other }] }),
      issue(1),
    ];
    const mine = await getMyReports(member);
    expect(mine).toMatchObject({ ok: true, linked: true });
    expect(mine.reports.map((r) => r.id)).toEqual([2, 1]);
    expect(mine.reports[0]).toMatchObject({ title: "Thrones", kind: "series", tvdbId: 79201, state: "resolved", season: 1, episode: 2, note: "Bad", answers: [{ who: "you", message: "More" }, { who: "answer", message: "Done" }] });
    expect(mine.reports[1]).toMatchObject({ title: "The Matrix", year: 1999, state: "open", type: "sound" });
    expect(mine.reports[1].art).not.toContain("overseerr");
    expect(JSON.stringify(mine)).not.toMatch(/secret|Somebody/);
  });

  it("leaves out only the report that can't be read", async () => {
    issues = [issue(2), issue(1)];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (url.endsWith("/issue/2") ? json({}, 500) : upstream(url, init))));
    const mine = await getMyReports(member);
    expect(mine.ok).toBe(true);
    expect(mine.reports.map((r) => r.id)).toEqual([1]);
    clearTtlCache();
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (/issue\/\d+$/.test(url) ? json({}, 500) : upstream(url, init))));
    expect(await getMyReports(member)).toMatchObject({ ok: false, reports: [] });
  });

  it("doesn't read a report's details again on the next poll", async () => {
    issues = [issue(1)];
    await getMyReports(member);
    await getMyReports(member);
    const details = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("/issue/1"));
    expect(details).toHaveLength(1);
  });

  it("drops a report whose own record names another author", async () => {
    issues = [issue(1)];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (url.endsWith("/issue/1") ? json({ ...issues[0], createdBy: other }) : upstream(url, init))));
    expect((await getMyReports(member)).reports).toEqual([]);
  });

  it("says when it can't be read, when no account is linked, and is empty without Overseerr", async () => {
    vi.mocked(getServiceSecret).mockResolvedValue(null);
    expect(await getMyReports(member)).toEqual({ reports: [], ok: true, linked: true });
    vi.mocked(getServiceSecret).mockResolvedValue("key");
    expect(await getMyReports({ id: "z", email: "none@x", role: "user" } as never)).toMatchObject({ linked: false });
    clearTtlCache();
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (url.includes("/issue") ? json({}, 500) : upstream(url, init))));
    expect(await getMyReports(member)).toEqual({ reports: [], ok: false, linked: true });
    linkRows.mockRejectedValue(new Error("db"));
    expect((await getMyReports(member)).ok).toBe(false);
  });
});
