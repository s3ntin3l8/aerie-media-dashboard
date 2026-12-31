// Space per person: the real route handler against a stubbed fetch.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(),
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `http://${id}.lan`, apiKey: "secret-key", insecureTls: false })),
  getServiceSecret: vi.fn(),
  getDeploymentSetting: vi.fn(async () => null),
}));

import { GET } from "@/app/api/library/space/people/route";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { ensureDb } from "@/lib/db/bootstrap";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import type { SpacePeople } from "@/lib/media/spaceTypes";

const GiB = 1024 ** 3;
const ME = "me@example.test";
const signIn = (role: "admin" | "user", levels: Partial<SectionLevels>) =>
  vi.mocked(getSessionUser).mockResolvedValue({ id: ME, email: ME, role, groups: [], levels: { ...NO_LEVELS, ...levels } } as never);

const movies = [
  { tmdbId: 1, title: "Shared", year: 2020, added: "2024-01-01", sizeOnDisk: 40 * GiB, images: [{ coverType: "poster", url: "/MediaCover/1/poster.jpg" }] },
  { tmdbId: 2, title: "Unasked", year: 2020, added: "2024-01-01", sizeOnDisk: 30 * GiB },
  { tmdbId: 3, title: "Declined Only", year: 2020, added: "2024-01-01", sizeOnDisk: 5 * GiB },
  { tmdbId: 4, title: "No File", year: 2020, sizeOnDisk: 0 },
];
const season = (seasonNumber: number, gib: number) => ({ seasonNumber, statistics: { sizeOnDisk: gib * GiB } });
const series = [
  {
    tvdbId: 100,
    tmdbId: 10,
    title: "The Show",
    year: 2021,
    added: "2024-01-01",
    // 2 GiB that no season accounts for.
    statistics: { sizeOnDisk: 113 * GiB },
    seasons: [season(0, 1), season(1, 20), season(2, 60), season(3, 30), season(4, 0)],
  },
];

const person = (id: number, displayName?: string, email?: string) => ({ id, displayName, email });
const movieRequest = (id: number, tmdbId: number, by: object | null, createdAt: string, status = 2) => ({
  id,
  status,
  type: "movie",
  createdAt,
  media: { tmdbId },
  requestedBy: by,
});
const showRequest = (id: number, seasons: number[], by: object, createdAt: string) => ({
  id,
  status: 5,
  type: "tv",
  createdAt,
  media: { tmdbId: 10, tvdbId: 100 },
  seasons: seasons.map((seasonNumber) => ({ seasonNumber })),
  requestedBy: by,
});

const MILO = person(2, "Milo Brandt", "milo@example.test");
const ADA = person(3, undefined, "ada@example.test");
const VIEWER = person(1, "Admin Person", ME);

let requests: object[];
let fail: (path: string, host: string) => boolean;
let total: number | undefined;
const calls: URL[] = [];

const fetchMock = async (input: string) => {
  const url = new URL(input);
  calls.push(url);
  const host = url.host.split(".")[0];
  const p = url.pathname;
  if (fail(p, host)) return Response.json({ message: "down" }, { status: 500 });
  if (p === "/api/v3/movie") return Response.json(movies);
  if (p === "/api/v3/series") return Response.json(series);
  if (p === "/api/v1/user") return Response.json({ pageInfo: { results: 1 }, results: [{ id: 1, email: ME }] });
  if (p === "/api/v1/request") {
    const skip = Number(url.searchParams.get("skip"));
    return Response.json({ pageInfo: { results: total ?? requests.length }, results: total ? [{ ...(requests[0] as object), id: skip + 1 }] : requests.slice(skip, skip + 100) });
  }
  if (p === "/api/v2") {
    const cmd = url.searchParams.get("cmd");
    const data =
      cmd === "get_users"
        ? [{ is_active: 1, keep_history: 1 }]
        : cmd === "get_libraries_table"
        ? { data: [{ section_id: 1, keep_history: 1 }] }
        : cmd === "get_history" && url.searchParams.get("media_type")
        ? { data: [], recordsFiltered: 0 }
        : cmd === "get_history"
        ? { data: [{ date: Date.parse("2023-01-01") / 1000 }] }
        : cmd === "get_libraries"
          ? [{ section_id: 1, section_type: "movie" }]
          : { data: [{ title: "Shared", year: 2020, last_played: Date.now() / 1000 }, { title: "Unasked", year: 2020, last_played: null }] };
    return Response.json({ response: { data } });
  }
  return new Response(null, { status: 404 });
};

const get = async (query = "") => {
  const res = await GET(new NextRequest(`http://app/api/library/space/people${query}`));
  return { res, body: (await res.json()) as SpacePeople };
};
const row = (body: SpacePeople, key: string) => body.people.find((p) => p.key === key);
const on = (...ids: string[]) =>
  vi.mocked(getServiceConfigs).mockResolvedValue(ids.map((id) => ({ id, name: id, cat: "automation", host: `${id}.lan`, active: true })) as never);

beforeAll(() => ensureDb());
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  clearTtlCache();
  calls.length = 0;
  total = undefined;
  fail = () => false;
  requests = [
    movieRequest(1, 1, ADA, "2025-02-01"),
    movieRequest(2, 1, MILO, "2025-01-01"),
    movieRequest(3, 3, MILO, "2025-01-01", 3),
    movieRequest(4, 2, ADA, "2025-01-01", 1),
    showRequest(5, [1, 2], MILO, "2025-01-01"),
    showRequest(6, [2, 3], VIEWER, "2025-03-01"),
    showRequest(7, [0], ADA, "2025-03-01"),
  ];
  vi.mocked(auth).mockResolvedValue({ user: { id: ME } } as never);
  on("radarr", "sonarr", "overseerr", "tautulli");
  vi.mocked(getServiceSecret).mockResolvedValue("secret-key");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  signIn("admin", ADMIN_LEVELS);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("GET /api/library/space/people", () => {
  it.each([
    ["no `library` write", { library: "read", approvals: "write" }],
    ["no `approvals` read", { library: "write" }],
  ] as const)("answers 403 with %s, asking nobody", async (_, levels) => {
    signIn("user", levels);
    expect((await get()).res.status).toBe(403);
    expect(calls).toEqual([]);
  });

  it("answers 401 without a session and 400 for an unknown person", async () => {
    expect((await get("?person=milo")).res.status).toBe(400);
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await get()).res.status).toBe(401);
  });

  it("counts a movie for the first who asked and a series season by season", async () => {
    const { body } = await get();
    expect(body.people.map((p) => [p.key, p.name, p.titles, p.sizeBytes / GiB])).toEqual([
      // Milo: the movie, seasons 1 and 2. The viewer: season 3. Ada: the specials.
      ["u2", "Milo Brandt", 2, 120],
      ["u1", "You", 1, 30],
      ["u3", "ada", 1, 1],
      // Waiting and declined requests led to nothing; 2 GiB of the series are in no season.
      ["none", "Not requested", 3, 37],
    ]);
    const reported = movies.reduce((n, m) => n + m.sizeOnDisk, 0) + series[0].statistics.sizeOnDisk;
    expect(body.people.reduce((n, p) => n + p.sizeBytes, 0)).toBe(reported);
    expect(row(body, "u1")?.you).toBe(true);
    expect(JSON.stringify(body)).not.toContain("@");
    expect(body.titles).toBeUndefined();
  });

  it("lists one person's titles, largest first, with their seasons", async () => {
    const { body } = await get("?person=u2");
    expect(body.titles?.map((t) => [t.title, t.sizeBytes / GiB, t.seasons, t.largestSeason])).toEqual([
      ["The Show", 80, [1, 2], 2],
      ["Shared", 40, undefined, undefined],
    ]);
    expect(body.titles?.[1].poster).toContain("svc=radarr");
  });

  it("gives a person who no longer exists one row", async () => {
    requests = [movieRequest(1, 1, null, "2025-01-01"), movieRequest(2, 2, null, "2025-01-01"), movieRequest(3, 3, person(9), "2025-01-01")];
    const { body } = await get();
    expect(row(body, "gone")).toMatchObject({ name: "Someone who has left", titles: 2 });
    expect(row(body, "u9")?.name).toBe("Someone");
  });

  it("counts what hasn't been watched for 12 months, and leaves out what isn't known", async () => {
    const { body } = await get();
    expect(body.history).toMatchObject({ known: true });
    // "Unasked" was never played; the series and "Declined Only" can't be matched.
    expect(row(body, "none")?.quietBytes).toBe(30 * GiB);
    expect(row(body, "u2")?.quietBytes).toBe(0);
  });

  it("leaves the column out without a history", async () => {
    on("radarr", "sonarr", "overseerr");
    const { body } = await get();
    expect(body.history).toEqual({ known: false, why: "none" });
    expect(body.people.every((p) => p.quietBytes === undefined)).toBe(true);
  });

  it("reads every page of requests", async () => {
    requests = [...Array.from({ length: 100 }, (_, i) => movieRequest(i + 10, 500 + i, ADA, "2026-01-01")), movieRequest(1, 1, MILO, "2024-01-01")];
    const { body } = await get();
    expect(row(body, "u2")?.sizeBytes).toBe(40 * GiB);
    expect(calls.filter((u) => u.pathname === "/api/v1/request").map((u) => u.searchParams.get("skip"))).toEqual(["0", "100"]);
  });

  it("says why nothing is counted instead of showing it as not requested", async () => {
    total = 1_000_000;
    expect((await get()).body).toMatchObject({ problem: "requests-incomplete", people: [] });
    clearTtlCache();
    total = undefined;
    fail = (p) => p === "/api/v1/request";
    expect((await get()).body).toMatchObject({ problem: "requests-unread", people: [] });
    on("radarr", "sonarr");
    expect((await get()).body).toMatchObject({ problem: "no-requests", people: [] });
  });

  it("says what couldn't be read", async () => {
    fail = (p) => p === "/api/v3/series";
    const { body } = await get();
    expect(body.unread).toEqual(["series"]);
    expect(row(body, "u1")).toBeUndefined();
  });

  it("doesn't read the viewing history when there is no library to match", async () => {
    fail = (p) => p === "/api/v3/movie" || p === "/api/v3/series";
    const { body } = await get();
    expect(body).toMatchObject({ people: [], unread: ["movie", "series"] });
    expect(calls.filter((u) => u.pathname === "/api/v2")).toEqual([]);
  });

  it("names no service to people who aren't admins", async () => {
    signIn("user", { library: "write", approvals: "read" });
    const { res, body } = await get("?person=u2");
    expect(res.status).toBe(200);
    expect(JSON.stringify(body)).not.toMatch(/radarr|sonarr/i);
  });
});
