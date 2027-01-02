// The library in numbers: both real route handlers against a stubbed fetch.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/auth/sectionLevels", () => ({ getSectionLevels: vi.fn(async () => ({ ...NO_LEVELS, library: "read" })) }));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(),
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `http://${id}.lan`, apiKey: "secret-key", insecureTls: false })),
  getServiceSecret: vi.fn(),
  getDeploymentSetting: vi.fn(async () => null),
}));

import { GET as numbersGET } from "@/app/api/library/numbers/route";
import { GET as spaceGET } from "@/app/api/library/numbers/space/route";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { ensureDb } from "@/lib/db/bootstrap";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { watchTimeText, type LibraryNumbers, type NumbersSpace } from "@/lib/media/libraryNumbersTypes";

const GiB = 1024 ** 3;
const NOW = Date.parse("2026-10-15T10:00:00Z");
const ME = "me@example.test";
const signIn = (role: "admin" | "user", levels: Partial<SectionLevels>, email = ME) =>
  vi.mocked(getSessionUser).mockResolvedValue({ id: email, email, role, groups: [], levels: { ...NO_LEVELS, ...levels } } as never);

const movie = (tmdbId: number, title: string, more: object) => ({ id: tmdbId, tmdbId, title, ...more });
const file = (resolution: number) => ({ quality: { quality: { resolution } } });
const movies = [
  movie(1, "Own", { year: 1968, added: "2026-10-01T00:00:00Z", genres: ["Drama", "Science Fiction"], runtime: 120, hasFile: true, sizeOnDisk: 40 * GiB, movieFile: file(2160) }),
  movie(2, "Theirs", { year: 1975, added: "2025-11-30T00:00:00Z", genres: ["Drama"], runtime: 100, hasFile: true, sizeOnDisk: 20 * GiB, movieFile: file(1080) }),
  movie(3, "Small", { year: 2024, added: "2025-10-01T00:00:00Z", genres: ["Drama"], hasFile: true, sizeOnDisk: 6 * GiB, movieFile: file(480) }),
  movie(4, "No quality", { added: "not a date", runtime: 90, hasFile: true, sizeOnDisk: 2 * GiB }),
  movie(5, "Not here", { year: 2024, genres: ["Comedy"], runtime: 500, hasFile: false }),
];
const shows = [
  { id: 7, tvdbId: 100, tmdbId: 10, title: "Show", year: 2021, added: "2026-10-02T00:00:00Z", genres: ["Drama"], runtime: 50, seasons: [{ seasonNumber: 1, statistics: { sizeOnDisk: 30 * GiB } }], statistics: { episodeFileCount: 60, episodeCount: 60, sizeOnDisk: 30 * GiB } },
  { id: 8, tvdbId: 101, title: "Empty", statistics: { episodeFileCount: 0, episodeCount: 8, sizeOnDisk: 0 } },
];
const ask = (id: number, by: { id: number; displayName: string }, extra: object) => ({ id, status: 2, createdAt: "2025-01-01", requestedBy: by, ...extra });
const ADA = { id: 3, displayName: "Ada Lind" };
const VIEWER = { id: 1, displayName: "Viewer Person" };
const requests = [
  ask(1, VIEWER, { type: "movie", media: { tmdbId: 1 } }),
  ask(2, ADA, { type: "movie", media: { tmdbId: 2 } }),
  ask(3, ADA, { type: "tv", media: { tmdbId: 10, tvdbId: 100 }, seasons: [{ seasonNumber: 1 }] }),
];

let fail: (path: string) => boolean;
const calls: string[] = [];
const fetchMock = async (input: string) => {
  const url = new URL(input);
  const p = url.pathname;
  calls.push(p);
  if (fail(p)) return Response.json({ message: "down" }, { status: 500 });
  if (p === "/api/v3/movie") return Response.json(movies);
  if (p === "/api/v3/series") return Response.json(shows);
  if (p === "/api/v3/qualityprofile") return Response.json([]);
  if (p === "/api/v1/user") return Response.json({ pageInfo: { results: 1 }, results: [{ id: 1, email: ME }] });
  if (p === "/api/v1/request") return Response.json({ pageInfo: { results: requests.length }, results: requests });
  return new Response(null, { status: 404 });
};

const read = async <T,>(handler: (r: NextRequest) => Promise<Response>, path: string) => {
  const res = await handler(new NextRequest(`http://app${path}`));
  const text = await res.text();
  return { status: res.status, text, body: JSON.parse(text) as T };
};
const numbers = () => read<LibraryNumbers>(numbersGET, "/api/library/numbers");
const space = (query = "") => read<NumbersSpace>(spaceGET, `/api/library/numbers/space${query}`);
const on = (...ids: string[]) =>
  vi.mocked(getServiceConfigs).mockResolvedValue(ids.map((id) => ({ id, name: id, cat: "automation", host: `${id}.lan`, active: true })) as never);

beforeAll(() => ensureDb());
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubGlobal("fetch", fetchMock);
  clearTtlCache();
  calls.length = 0;
  fail = () => false;
  vi.mocked(auth).mockResolvedValue({ user: { id: ME } } as never);
  on("radarr", "sonarr", "overseerr");
  vi.mocked(getServiceSecret).mockResolvedValue("secret-key");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  signIn("admin", ADMIN_LEVELS);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("GET /api/library/numbers", () => {
  it("answers 401 without a session and 403 without `library` read, asking nobody", async () => {
    signIn("user", { requests: "write" });
    expect((await numbers()).status).toBe(403);
    expect((await space()).status).toBe(403);
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await numbers()).status).toBe(401);
    expect((await space()).status).toBe(401);
    expect(calls).toEqual([]);
  });

  it("counts what is here, and every title's genres, decades and months", async () => {
    signIn("user", { library: "read" });
    const { body, text } = await numbers();
    expect(body).toMatchObject({ movies: 4, series: 1, episodes: 60, unread: [], configured: ["movie", "series"] });
    // Movies here with a length, and 60 episodes; the title that isn't here doesn't count.
    expect(body.minutes).toBe(120 + 100 + 90 + 60 * 50);
    expect(body.genres.map((g) => [g.key, g.count])).toEqual([["drama", 4], ["comedy", 1], ["sci-fi", 1]]);
    expect(body.quality).toEqual({ bars: [{ label: "4K", count: 1 }, { label: "1080p", count: 1 }, { label: "720p", count: 0 }, { label: "Lower", count: 1 }], unknown: 1 });
    expect(body.decades.map((d) => [d.label, d.count])).toEqual([["Older", 1], ["1970s", 1], ["1980s", 0], ["1990s", 0], ["2000s", 0], ["2010s", 0], ["2020s", 3]]);
    // October 2025 is thirteen months back.
    expect(body.added.map((m) => m.month)[0]).toBe("2025-11");
    expect(body.added.at(-1)).toEqual({ month: "2026-10", count: 2 });
    expect(body.added.reduce((n, m) => n + m.count, 0)).toBe(3);
    expect(text).not.toContain("sizeBytes");
  });

  it("reads the services once in five minutes", async () => {
    await numbers();
    await numbers();
    expect(calls.filter((p) => p === "/api/v3/movie")).toHaveLength(1);
  });

  it("leaves out the figures of a service that can't be read, and never says 0", async () => {
    fail = (p) => p === "/api/v3/series";
    const { body } = await numbers();
    expect(body.unread).toEqual(["series"]);
    expect(body.movies).toBe(4);
    for (const key of ["series", "episodes", "minutes"]) expect(body).not.toHaveProperty(key);
    expect(body.genres[0]).toMatchObject({ key: "drama", count: 3 });
  });

  it("has nothing to draw when neither can be read", async () => {
    fail = (p) => p.startsWith("/api/v3/");
    const { body } = await numbers();
    expect(body).toMatchObject({ unread: ["movie", "series"], genres: [], decades: [], added: [] });
    expect(body).not.toHaveProperty("movies");
    expect(body).not.toHaveProperty("quality");
  });

  it("leaves a service that isn't set up unsaid", async () => {
    on("radarr");
    const { body } = await numbers();
    expect(body).toMatchObject({ configured: ["movie"], unread: [] });
    expect(body).not.toHaveProperty("series");
    expect(body.minutes).toBe(310);
  });
});

describe("GET /api/library/numbers/space", () => {
  it("gives a member with `requests` read their own row and nothing of anyone else", async () => {
    signIn("user", { library: "read", requests: "read" });
    const { body, text } = await space();
    expect(body).toEqual({ own: { sizeBytes: 40 * GiB, titles: 1, unread: [] } });
    expect(text).not.toContain("Ada");
    expect(text).not.toContain(String(20 * GiB));
    expect(text).not.toContain(String(98 * GiB));
  });

  it("gives nothing without `requests` read", async () => {
    signIn("user", { library: "read" });
    expect((await space()).body).toEqual({});
    expect(calls).toEqual([]);
  });

  it("gives `library` write without `approvals` the whole and no people", async () => {
    signIn("user", { library: "write" });
    const { body, text } = await space();
    expect(body).toEqual({
      whole: {
        unread: [],
        movie: { sizeBytes: 68 * GiB, averageBytes: 17 * GiB },
        series: { sizeBytes: 30 * GiB, averageBytes: 0.5 * GiB },
      },
    });
    expect(text).not.toContain("Ada");
    expect(calls).not.toContain("/api/v1/request");
  });

  it("gives approvers with `library` write every person, largest first", async () => {
    const { body } = await space();
    expect(body.people?.people.map((p) => [p.key, p.name, p.sizeBytes / GiB])).toEqual([
      ["u3", "Ada Lind", 50],
      ["u1", "You", 40],
      ["none", "Not requested", 8],
    ]);
    expect(body.own).toMatchObject({ sizeBytes: 40 * GiB });
  });

  it("is a friend's answer with ?as=friend", async () => {
    expect((await space("?as=friend")).body).toEqual({});
  });

  it("leaves the own part out without a request account", async () => {
    signIn("user", { library: "read", requests: "read" }, "nobody@example.test");
    expect((await space()).body).toEqual({});
  });

  it("leaves the own part out when the requests can't be read", async () => {
    signIn("user", { library: "read", requests: "read" });
    fail = (p) => p === "/api/v1/request";
    expect((await space()).body).toEqual({});
  });

  it("says what couldn't be read, without a wrong zero", async () => {
    fail = (p) => p === "/api/v3/movie";
    const { body } = await space();
    // Their one movie can't be read: nothing of theirs found is not nothing there.
    expect(body).not.toHaveProperty("own");
    expect(body.whole).toEqual({ unread: ["movie"], series: { sizeBytes: 30 * GiB, averageBytes: 0.5 * GiB } });
    expect(body.people?.unread).toEqual(["movie"]);
  });
});

describe("how long it takes to watch it all", () => {
  it("is in days, and in hours when short", () => {
    expect(watchTimeText(391 * 1440 + 100)).toBe("391 days");
    expect(watchTimeText(31 * 60)).toBe("31 hours");
    expect(watchTimeText(20)).toBe("1 hour");
    expect(watchTimeText(0)).toBeNull();
    expect(watchTimeText(undefined)).toBeNull();
  });
});
