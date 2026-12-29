// Stopping a stream: the real action against a stubbed fetch.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn() }));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(async () => [
    { id: "plex", name: "Plex", host: "plex.lan", cat: "stream" },
    { id: "tautulli", name: "Tautulli", host: "tautulli.lan", cat: "system" },
    { id: "jellyfin", name: "Jellyfin", host: "jellyfin.lan", cat: "stream" },
  ]),
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `http://${id}.lan`, apiKey: "secret-key", insecureTls: false })),
  getServiceSecret: vi.fn(),
  getDeploymentSetting: vi.fn(async () => null),
}));

import { stopStream } from "@/app/(portal)/streams/actions";
import { tautulliLiveStreams } from "@/lib/integrations/clients/streamStop";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { getServiceSecret } from "@/lib/integrations/registry";
import { getSessionUser } from "@/lib/session";

const signIn = (over: Partial<SectionLevels>) =>
  vi.mocked(getSessionUser).mockResolvedValue({ id: "u2", name: "Bo", role: "user", groups: [], levels: { ...NO_LEVELS, ...over } } as never);
const rows = () => db.select().from(schema.actionLog);

const plexSession = {
  session_key: "101", session_id: "abc", media_type: "movie", title: "Dune", full_title: "Dune",
  user: "ada@example.com", player: "TV", state: "playing",
};
const plexShown = { user: "ada@example.com", title: "Dune", playbackId: "abc" };
const jfSession = {
  Id: "s9", UserId: "u9", UserName: "Milo", DeviceName: "Phone", SupportsRemoteControl: true,
  NowPlayingItem: { Id: "i1", Name: "Low Water", Type: "Episode", SeriesName: "Ledger", ParentIndexNumber: 3, IndexNumber: 2 },
};
const jfShown = { user: "Milo", title: "Ledger", ep: "Low Water", season: 3, episode: 2, playbackId: "i1" };

let sessions: unknown[] = [plexSession];
let terminate: () => Response;
let jellyfin: (path: string) => Response;
const fetchMock = vi.fn(async (input: string, _init?: RequestInit) => {
  const url = new URL(input);
  if (url.host === "tautulli.lan") {
    if (url.searchParams.get("cmd") === "get_activity") return Response.json({ response: { result: "success", data: { sessions } } });
    return terminate();
  }
  if (url.pathname === "/Sessions") return Response.json([jfSession]);
  return jellyfin(url.pathname);
});
const calls = () => fetchMock.mock.calls.map(([u]) => new URL(u));
const stops = () => calls().filter((u) => u.searchParams.get("cmd") === "terminate_session" || u.pathname.endsWith("/Playing/Stop"));

beforeAll(async () => { await ensureDb(); });
beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.mocked(getServiceSecret).mockResolvedValue("secret-key");
  vi.mocked(getServiceAccess).mockResolvedValue(() => true);
  signIn({ streams: "read", system: "write" });
  sessions = [plexSession];
  terminate = () => Response.json({ response: { result: "success" } });
  jellyfin = () => new Response(null, { status: 204 });
  await db.delete(schema.actionLog);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("Plex", () => {
  it("stops the chosen session with the message and records who did it", async () => {
    sessions = [{ ...plexSession, session_key: "100", session_id: "other" }, plexSession];
    expect(await stopStream("tt-101", plexShown, "  Back soon  ")).toEqual({ ok: true, message: "The stream was stopped." });
    expect(stops()).toHaveLength(1);
    expect(Object.fromEntries(stops()[0].searchParams)).toEqual({ apikey: "secret-key", cmd: "terminate_session", session_id: "abc", message: "Back soon" });
    expect(await rows()).toMatchObject([{ userName: "Bo", action: "Stop stream", serviceId: "tautulli", target: "ada: Dune", ok: true }]);
  });

  it("sends no empty message", async () => {
    expect((await stopStream("tt-101", plexShown, "  ")).ok).toBe(true);
    expect(Object.fromEntries(stops()[0].searchParams)).toEqual({ apikey: "secret-key", cmd: "terminate_session", session_id: "abc" });
  });

  it("never stops by the reusable session key", async () => {
    sessions = [{ ...plexSession, session_id: undefined }];
    expect(await stopStream("tt-101", { ...plexShown, playbackId: undefined }, "")).toEqual({ ok: false, message: "This stream can't be stopped." });
    expect(stops()).toEqual([]);
  });

  it("sends nothing for a session without an id, even when asked directly", async () => {
    sessions = [{ ...plexSession, session_id: undefined }];
    const [live] = await tautulliLiveStreams();
    await expect(live.stop("")).rejects.toThrow("no session id");
    expect(stops()).toEqual([]);
  });

  it.each([200, 400])("says that Plex needs a Plex Pass (HTTP %i)", async (status) => {
    terminate = () => Response.json({ response: { result: "error", message: "No Plex Pass subscription" } }, { status });
    expect(await stopStream("tt-101", plexShown, "")).toEqual({ ok: false, message: "Plex needs a Plex Pass to stop a stream." });
    expect(await rows()).toMatchObject([{ ok: false }]);
  });

  it("names no hidden media server", async () => {
    vi.mocked(getServiceAccess).mockResolvedValue((s) => s.id !== "plex");
    terminate = () => Response.json({ response: { result: "error", message: "No Plex Pass subscription" } });
    expect((await stopStream("tt-101", plexShown, "")).message).toBe("The media server needs a paid pass to stop a stream.");
    terminate = () => Response.json({ response: { result: "error", message: "boom" } });
    expect((await stopStream("tt-101", plexShown, "")).message).toBe("The stream could not be stopped. Please try again.");
  });

  it("still gives the reason when only the reporting tool is hidden", async () => {
    vi.mocked(getServiceAccess).mockResolvedValue((s) => s.id !== "tautulli");
    terminate = () => Response.json({ response: { result: "error", message: "No Plex Pass subscription" } });
    expect((await stopStream("tt-101", plexShown, "")).message).toBe("Plex needs a Plex Pass to stop a stream.");
    terminate = () => Response.json({ response: { result: "error", message: "boom" } });
    expect((await stopStream("tt-101", plexShown, "")).message).toBe("The stream could not be stopped: boom");
    terminate = () => Response.json({ response: { result: "error", message: "Tautulli is restarting" } });
    expect((await stopStream("tt-101", plexShown, "")).message).toBe("The stream could not be stopped. Please try again.");
  });

  it("shows another upstream error without address or key", async () => {
    terminate = () => Response.json({ response: { result: "error", message: "No session at http://plex.lan/x?apikey=secret-key" } });
    const result = await stopStream("tt-101", plexShown, "");
    expect(result.message).toContain("No session at [url]");
    expect(result.message).not.toMatch(/plex\.lan|secret-key/);
  });

  it("says so when the answer is not Tautulli's", async () => {
    terminate = () => new Response("nope", { status: 502 });
    expect((await stopStream("tt-101", plexShown, "")).message).toContain("HTTP 502");
  });

  it("stops nothing when the stream has already ended", async () => {
    sessions = [{ ...plexSession, session_key: "102" }];
    expect(await stopStream("tt-101", plexShown, "")).toEqual({ ok: false, message: "This stream has already ended." });
    expect(stops()).toEqual([]);
    expect(await rows()).toEqual([]);
  });

  it.each([
    ["another title", { title: "Salt", full_title: "Salt" }],
    ["another person", { user: "milo@example.com" }],
    ["a later playback of the same title", { session_id: "def" }],
    ["the next episode", { media_type: "episode", grandparent_title: "Dune", parent_media_index: "1", media_index: "2" }],
  ])("stops nothing when the key now means %s", async (_name, change) => {
    sessions = [{ ...plexSession, ...change }];
    const result = await stopStream("tt-101", plexShown, "");
    expect(result).toEqual({ ok: false, message: "Something else is playing there now, so nothing was stopped." });
    expect(stops()).toEqual([]);
  });

  it("stops nothing when the streams can't be read", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ response: { result: "error", data: {} } }));
    expect((await stopStream("tt-101", plexShown, "")).ok).toBe(false);
    expect(stops()).toEqual([]);
  });
});

describe("Jellyfin", () => {
  it("sends the message, then stops the session", async () => {
    expect((await stopStream("jf-s9", jfShown, "Back soon")).ok).toBe(true);
    expect(calls().map((u) => u.pathname)).toEqual(["/Sessions", "/Sessions/s9/Message", "/Sessions/s9/Playing/Stop"]);
    const [, init] = fetchMock.mock.calls[1];
    expect(JSON.parse(init!.body as string)).toMatchObject({ Text: "Back soon" });
    expect(init!.headers).toMatchObject({ Authorization: 'MediaBrowser Token="secret-key"' });
    expect(await rows()).toMatchObject([{ serviceId: "jellyfin", target: "Milo: Ledger S3E2", ok: true }]);
  });

  it("stops a player that can't show the message, and skips an empty one", async () => {
    jellyfin = (path) => new Response(null, { status: path.endsWith("/Message") ? 400 : 204 });
    expect((await stopStream("jf-s9", jfShown, "Hi")).ok).toBe(true);
    fetchMock.mockClear();
    expect((await stopStream("jf-s9", jfShown, "")).ok).toBe(true);
    expect(calls().map((u) => u.pathname)).toEqual(["/Sessions", "/Sessions/s9/Playing/Stop"]);
  });

  it("reports a failed stop", async () => {
    jellyfin = () => new Response(null, { status: 500 });
    const result = await stopStream("jf-s9", jfShown, "");
    expect(result.ok).toBe(false);
    expect(result.message).toContain("HTTP 500");
    expect(result.message).not.toContain("jellyfin.lan");
  });

  it("leaves a player that takes no commands alone", async () => {
    fetchMock.mockResolvedValueOnce(Response.json([{ ...jfSession, SupportsRemoteControl: false }]));
    expect((await stopStream("jf-s9", jfShown, "")).message).toBe("This stream can't be stopped.");
    expect(stops()).toEqual([]);
  });
});

describe("refusals", () => {
  it.each<[string, Partial<SectionLevels>]>([
    ["`system` write", { streams: "write", system: "read" }],
    ["`streams` read", { system: "write" }],
  ])("needs %s, and asks no upstream without it", async (_name, levels) => {
    signIn(levels);
    expect(await stopStream("tt-101", plexShown, "")).toEqual({ ok: false, message: "You may not stop streams." });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await rows()).toEqual([]);
  });

  it("passes on anything but a refusal", async () => {
    vi.mocked(getSessionUser).mockRejectedValue(new Error("boom"));
    await expect(stopStream("tt-101", plexShown, "")).rejects.toThrow("boom");
  });

  it.each(["ab-1", 7 as unknown as string])("knows no stream %s", async (id) => {
    expect((await stopStream(id, plexShown, "")).ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks nothing of an unconfigured service", async () => {
    vi.mocked(getServiceSecret).mockResolvedValue(null);
    expect((await stopStream("tt-101", plexShown, "")).message).toBe("Streams can't be stopped right now.");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
