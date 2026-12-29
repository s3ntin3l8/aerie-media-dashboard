// Getting subtitles: the real action and route against a stubbed fetch.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn() }));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(),
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `http://${id}.lan`, apiKey: `${id}-key`, insecureTls: false })),
  getServiceSecret: vi.fn(),
  getDeploymentSetting: vi.fn(async () => null),
}));

import { getSubtitles } from "@/app/(portal)/library/subtitle-actions";
import { GET } from "@/app/api/media/subtitles/route";
import { auth } from "@/auth";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { clearTtlCache, cached } from "@/lib/integrations/clients/cache";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { clearSearches } from "@/lib/media/subtitleSearches";
import { searchText, type SubtitleData } from "@/lib/media/subtitleTypes";
import { getSessionUser } from "@/lib/session";

const signIn = (over: Partial<SectionLevels>, role = "user") =>
  vi.mocked(getSessionUser).mockResolvedValue({ id: "u2", name: "Bo", role, groups: [], levels: { ...NO_LEVELS, ...over } } as never);
const rows = () => db.select().from(schema.actionLog);
const services = (...ids: string[]) =>
  vi.mocked(getServiceConfigs).mockResolvedValue(ids.map((id) => ({ id, name: id, host: `${id}.lan`, cat: "automation", active: true })) as never);

const lang = (code2: string, name: string, over: object = {}) => ({ code2, name, forced: false, hi: false, ...over });
const GERMAN = lang("de", "German");
const GERMAN_HI = lang("de", "German", { hi: true });

/** What Bazarr lists as missing for the movie and for episode S01E02. */
let missing: ReturnType<typeof lang>[];
/** What a PATCH does. */
let patch: (url: URL, signal: AbortSignal) => Response | Promise<Response>;
let jobs: () => Response;
let bazarrDown: boolean;
let movieHasFile: boolean;

const found = () => {
  missing = missing.filter((m) => m !== GERMAN);
  return new Response(null, { status: 204 });
};
const nothing = () => new Response(null, { status: 204 });

const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
  const url = new URL(input);
  if (url.host === "radarr.lan") return Response.json(url.searchParams.get("tmdbId") === "9104" ? [{ id: 7, title: "Night Tram" }] : []);
  if (url.host === "sonarr.lan") return Response.json([{ id: 3, title: "Harbour" }]);
  if (bazarrDown) return new Response("", { status: 502 });
  if (init?.method === "PATCH") return patch(url, init.signal!);
  if (url.pathname === "/api/system/jobs") return jobs();
  const subtitles = [lang("en", "English"), lang("fr", "French", { forced: "True" })];
  if (url.pathname === "/api/movies") return Response.json({ data: movieHasFile ? [{ radarrId: 7, subtitles, missing_subtitles: missing }] : [] });
  return Response.json({
    data: [
      { sonarrSeriesId: 3, sonarrEpisodeId: 32, season: 1, episode: 2, subtitles, missing_subtitles: missing },
      { sonarrSeriesId: 3, sonarrEpisodeId: 31, season: 1, episode: 1, subtitles: [{ code2: "de" }], missing_subtitles: [] },
      { sonarrSeriesId: 3, sonarrEpisodeId: 41, season: 2, episode: 1, subtitles: [], missing_subtitles: [] },
    ],
  });
});
const patches = () => fetchMock.mock.calls.filter(([, i]) => i?.method === "PATCH").map(([u, i]) => ({ url: new URL(u), init: i! }));

async function read(query = "kind=movie&id=9104"): Promise<SubtitleData> {
  const res = await GET(new NextRequest(`http://aerie/api/media/subtitles?${query}`));
  expect(res.status).toBe(200);
  return res.json();
}
const MOVIE = { kind: "movie" as const, id: 9104, language: "de" };
const EPISODE = { kind: "series" as const, id: 79201, season: 1, episode: 2, language: "de" };
const states = async (query?: string) => (await read(query)).searches.map((s) => s.state);
/** Let the search under way finish. */
const finish = () => vi.advanceTimersByTimeAsync(70_000);

beforeAll(async () => { await ensureDb(); });
beforeEach(async () => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  clearSearches();
  clearTtlCache();
  services("bazarr", "radarr", "sonarr");
  vi.mocked(getServiceSecret).mockResolvedValue("key");
  vi.mocked(getServiceAccess).mockResolvedValue(() => true);
  vi.mocked(auth).mockResolvedValue({ user: { id: "u2" } } as never);
  signIn({ library: "write" });
  missing = [GERMAN, GERMAN_HI];
  patch = found;
  jobs = () => Response.json({ data: [] });
  bazarrDown = false;
  movieHasFile = true;
  await db.delete(schema.actionLog);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("reading", () => {
  it("lists languages by name, the two German variants apart, without ids or codes of Bazarr's records", async () => {
    expect(await read()).toEqual({
      configured: true,
      ok: true,
      items: [{ has: ["English", "French (forced)"], missing: [{ key: "de", name: "German" }, { key: "de:hi", name: "German (hearing impaired)" }] }],
      searches: [],
    });
    const bazarr = fetchMock.mock.calls.find(([u]) => u.includes("bazarr.lan"))!;
    expect((bazarr[1]!.headers as Record<string, string>)["X-API-KEY"]).toBe("bazarr-key");
  });

  it("lists one season's episodes, and names a language Bazarr didn't name", async () => {
    const data = await read("kind=series&id=79201&season=1");
    expect(data.items.map((i) => [i.episode, i.has])).toEqual([[1, ["German"]], [2, ["English", "French (forced)"]]]);
  });

  it("has nothing for a title without a file or one Radarr doesn't have", async () => {
    movieHasFile = false;
    expect((await read()).items).toEqual([]);
    expect((await read("kind=movie&id=1")).items).toEqual([]);
  });

  it("leaves the section out without Bazarr", async () => {
    services("radarr", "sonarr");
    expect(await read()).toMatchObject({ configured: false, items: [] });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await getSubtitles(MOVIE)).toEqual({ ok: false, message: "Subtitles can’t be fetched right now." });
  });

  it("names Bazarr only to someone who may see it", async () => {
    bazarrDown = true;
    signIn({ library: "read" });
    expect(await read()).toMatchObject({ ok: false, down: "Bazarr" });
    vi.mocked(getServiceAccess).mockResolvedValue((s: { id: string }) => s.id !== "bazarr");
    expect((await read()).down).toBeUndefined();
  });

  it("says only that something didn't answer when Radarr is down", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 500 }));
    expect(await read()).toEqual({ configured: true, ok: false, items: [], searches: [] });
  });

  it("checks who asks and what for", async () => {
    const status = async (q: string) => (await GET(new NextRequest(`http://aerie/api/media/subtitles?${q}`))).status;
    expect(await status("kind=show&id=1")).toBe(400);
    expect(await status("kind=movie&id=x")).toBe(400);
    expect(await status("kind=series&id=1")).toBe(400);
    signIn({});
    expect(await status("kind=movie&id=9104")).toBe(403);
    vi.mocked(auth).mockResolvedValue(null as never);
    expect(await status("kind=movie&id=9104")).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("getting one", () => {
  it("searches for a movie with Radarr's id and Bazarr's flags, and records it", async () => {
    await cached("bazarr:wanted", 60_000, async () => "old");
    expect(await getSubtitles(MOVIE)).toEqual({ ok: true });
    await finish();
    expect(patches()).toHaveLength(1);
    expect(patches()[0].url.pathname).toBe("/api/movies/subtitles");
    expect(Object.fromEntries(patches()[0].url.searchParams)).toEqual({ radarrid: "7", language: "de", forced: "false", hi: "false" });
    expect((await read()).searches).toEqual([{ key: "de", name: "German", state: "found" }]);
    expect(searchText({ name: "German", state: "found" })).toBe("German subtitles are here");
    expect(await cached("bazarr:wanted", 60_000, async () => "new")).toBe("new");
    expect(await rows()).toMatchObject([{ userName: "Bo", action: "Get subtitles", serviceId: "bazarr", target: "Night Tram: German", ok: true }]);
  });

  it("searches for an episode by its season and number, the hearing impaired variant", async () => {
    patch = () => {
      missing = [GERMAN];
      return new Response(null, { status: 204 });
    };
    expect(await getSubtitles({ ...EPISODE, language: "de:hi" })).toEqual({ ok: true });
    await finish();
    expect(patches()[0].url.pathname).toBe("/api/episodes/subtitles");
    expect(Object.fromEntries(patches()[0].url.searchParams)).toEqual({ seriesid: "3", episodeid: "32", language: "de", forced: "false", hi: "true" });
    expect((await read("kind=series&id=79201&season=1")).searches).toEqual([{ episode: 2, key: "de:hi", name: "German (hearing impaired)", state: "found" }]);
    expect((await rows())[0].target).toBe("Harbour S1E2: German (hearing impaired)");
  });

  it("reads only the one episode again while it waits", async () => {
    await getSubtitles(EPISODE);
    await finish();
    const reads = fetchMock.mock.calls.map(([u]) => new URL(u)).filter((u) => u.pathname === "/api/episodes");
    expect(reads.at(-1)!.searchParams.get("episodeid[]")).toBe("32");
  });

  it("claims nothing from a 204 alone", async () => {
    patch = nothing;
    await getSubtitles(MOVIE);
    await finish();
    expect(await states()).toEqual(["none"]);
    expect(searchText({ name: "German", state: "none" })).toBe("Nothing found right now");
  });

  it("waits for the queued job of a newer Bazarr before it says anything", async () => {
    patch = nothing;
    // Ours is queued by the PATCH; someone else's search was already waiting and stays.
    const other = { job_id: 1, job_name: "Searching subtitles", status: "pending" };
    let open = [other];
    patch = () => {
      open = [other, { job_id: 2, job_name: "Searching DE for Night Tram", status: "running" }];
      return nothing();
    };
    jobs = () => Response.json({ data: open });
    await getSubtitles(MOVIE);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await states()).toEqual(["searching"]);
    open = [other, { job_id: 2, job_name: "Searched DE for Night Tram", status: "completed" }];
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await states()).toEqual(["none"]);
  });

  it.each([
    ["no job list", () => new Response("", { status: 404 })],
    ["the web page", () => new Response("<html></html>")],
    ["another shape", () => Response.json({})],
  ])("takes the answer as final from an older Bazarr with %s", async (_, answer) => {
    patch = nothing;
    jobs = answer;
    await getSubtitles(MOVIE);
    await vi.advanceTimersByTimeAsync(100);
    expect(await states()).toEqual(["none"]);
  });

  it("is still looking when the job list fails or the job runs past the limit", async () => {
    patch = nothing;
    jobs = () => new Response("", { status: 500 });
    await getSubtitles(MOVIE);
    await finish();
    expect(await states()).toEqual(["still"]);
  });

  it("says the file couldn't be saved on 409, the reason to admins only", async () => {
    patch = () => Response.json({ message: "Unable to save subtitles file." }, { status: 409 });
    await getSubtitles(MOVIE);
    await finish();
    expect((await read()).searches).toEqual([{ key: "de", name: "German", state: "unsaved" }]);
    signIn({ library: "write" }, "admin");
    expect((await read()).searches[0].reason).toContain("409");
    expect((await rows())[0].ok).toBe(false);
  });

  it("says the search didn't work on another error", async () => {
    patch = () => new Response("", { status: 500 });
    await getSubtitles(MOVIE);
    await finish();
    expect(await states()).toEqual(["failed"]);
  });

  it("gives the search 60 seconds, answers the page at once, and claims no result on a time-out", async () => {
    let aborted = false;
    patch = (_, signal) =>
      new Promise<Response>((_resolve, reject) =>
        signal.addEventListener("abort", () => {
          aborted = true;
          reject(new Error("This operation was aborted"));
        }),
      );
    expect(await getSubtitles(MOVIE)).toEqual({ ok: true });
    await vi.advanceTimersByTimeAsync(59_000);
    expect(aborted).toBe(false);
    expect(await states()).toEqual(["searching"]);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(aborted).toBe(true);
    expect(await states()).toEqual(["still"]);
  });

  it("searches once for two taps, and forgets the result after a while", async () => {
    let release!: (r: Response) => void;
    patch = () => new Promise<Response>((resolve) => (release = resolve));
    const both = await Promise.all([getSubtitles(MOVIE), getSubtitles(MOVIE)]);
    expect(both).toEqual([{ ok: true }, { ok: true }]);
    expect(await getSubtitles(MOVIE)).toEqual({ ok: true });
    await vi.advanceTimersByTimeAsync(10);
    expect(patches()).toHaveLength(1);
    release(found());
    await finish();
    await vi.advanceTimersByTimeAsync(6 * 60_000);
    expect((await read()).searches).toEqual([]);
  });

  it("takes only a language Bazarr reports as missing now", async () => {
    expect(await getSubtitles({ ...MOVIE, language: "fr" })).toEqual({ ok: false, message: "That subtitle isn’t missing any more." });
    expect(await getSubtitles({ ...EPISODE, episode: 9 })).toMatchObject({ ok: false });
    expect(patches()).toEqual([]);
    expect((await read()).searches).toEqual([]);
  });

  it("does nothing for a bad request or while Bazarr is down", async () => {
    for (const bad of [null, { ...MOVIE, kind: "x" }, { ...MOVIE, id: -1 }, { ...MOVIE, season: 1 }, { ...EPISODE, episode: undefined }]) {
      expect(await getSubtitles(bad as never)).toMatchObject({ ok: false });
    }
    bazarrDown = true;
    expect(await getSubtitles(MOVIE)).toEqual({ ok: false, message: "Subtitles can’t be fetched right now." });
    expect(patches()).toEqual([]);
  });

  it("refuses someone without library write, and shows them no searches", async () => {
    await getSubtitles(MOVIE);
    await finish();
    signIn({ library: "read" });
    fetchMock.mockClear();
    expect(await getSubtitles(MOVIE)).toEqual({ ok: false, message: "You may not get subtitles." });
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await read()).searches).toEqual([]);
    expect(await rows()).toHaveLength(1);
  });

  it("doesn't swallow other sign-in errors", async () => {
    vi.mocked(getSessionUser).mockRejectedValueOnce(new Error("db gone"));
    await expect(getSubtitles(MOVIE)).rejects.toThrow("db gone");
  });

  it("has words for every state", () => {
    for (const state of ["searching", "unsaved", "still", "failed"] as const) expect(searchText({ name: "German", state })).toBeTruthy();
  });
});
