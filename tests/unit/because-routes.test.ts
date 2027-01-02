import { describe, it, expect, vi, beforeEach, beforeAll, afterEach } from "vitest";

// "Because you watched" and "More like this" through their routes, with the real registry, visibility,
// account matching and library index. Only the session and the upstreams (fetch) are stand-ins.
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));

import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { GET as becauseGET } from "@/app/api/discover/because/route";
import { GET as similarGET } from "@/app/api/media/[kind]/[id]/similar/route";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { encrypt } from "@/lib/crypto";
import { invalidateRegistryCache } from "@/lib/integrations/registry";
import { bustBrowseLists } from "@/lib/integrations/clients/overseerr-discover";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { clearSeriesIds } from "@/lib/media/seriesIds";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";

const DAY = 86_400_000;
const ago = (days: number) => Math.floor((Date.now() - days * DAY) / 1000);

/** The library: movies 1 to 3 in Radarr, one series in Sonarr. */
const MOVIES = [
  { id: 1, tmdbId: 101, title: "Own Film", year: 2024, hasFile: true },
  { id: 2, tmdbId: 102, title: "Other Film", year: 2023, hasFile: true },
  { id: 3, tmdbId: 103, title: "Older Film", year: 2022, hasFile: true },
  { id: 4, tmdbId: 104, title: "Salt & Light", year: 2024, hasFile: true },
];
const SHOWS = [{ id: 7, tvdbId: 900, tmdbId: 201, title: "Own Show", year: 2020 }];

/** Keys of Tautulli's titles. */
const META: Record<string, { title: string; year: number }> = {
  own: { title: "Own Film", year: 2024 },
  other: { title: "Other Film", year: 2023 },
  older: { title: "Older Film", year: 2022 },
  gone: { title: "Not In Library", year: 2024 },
  show: { title: "Own Show", year: 2020 },
  amp: { title: "Salt &amp; Light", year: 2024 },
};

type Play = { key: string; days: number; percent?: number };
let history: Record<string, { movie: Play[]; episode: Play[] }>;
let recommended: Record<string, unknown[]>;
let down: RegExp | null;
let seen: URL[];
let jfHistory: { played: unknown[]; started: unknown[] };

const title = (id: number, over: Record<string, unknown> = {}) => ({ id, mediaType: "movie", title: `Pick ${id}`, releaseDate: "2021-01-01", ...over });
const picks = (n: number) => Array.from({ length: n }, (_, i) => title(500 + i));

function tautulli(q: URLSearchParams): unknown {
  switch (q.get("cmd")) {
    case "get_users":
      return [
        { user_id: 11, email: "mia@x.example" },
        { user_id: 22, email: "sam@x.example" },
      ];
    case "get_metadata":
      return META[q.get("rating_key")!] ?? null;
    case "get_history": {
      const type = q.get("media_type") as "movie" | "episode";
      const rows = history[q.get("user_id")!]?.[type] ?? [];
      return {
        data: rows.map((p) => ({
          [type === "movie" ? "rating_key" : "grandparent_rating_key"]: p.key,
          [type === "movie" ? "title" : "grandparent_title"]: META[p.key].title,
          year: META[p.key].year,
          percent_complete: p.percent ?? 100,
          watched_status: (p.percent ?? 100) >= 85 ? 1 : 0.5,
          date: ago(p.days),
        })),
      };
    }
  }
  return null;
}

const fakeFetch = vi.fn(async (input: string | URL) => {
  const url = new URL(String(input));
  seen.push(url);
  const path = url.pathname + url.search;
  if (down?.test(url.host + path)) return new Response("no", { status: 500 });
  if (url.hostname === "tautulli.test") return Response.json({ response: { result: "success", data: tautulli(url.searchParams) } });
  if (url.hostname === "radarr.test") return Response.json(url.pathname === "/api/v3/movie" ? MOVIES : []);
  if (url.hostname === "sonarr.test") {
    if (url.pathname === "/api/v3/series") return Response.json(url.searchParams.get("tvdbId") === "900" || !url.search ? SHOWS : []);
    return Response.json([]);
  }
  if (url.hostname === "jellyfin.test") {
    if (url.pathname === "/Users") return Response.json([{ Id: "jf-mia" }]);
    const q = url.searchParams;
    if (q.get("Ids")) return Response.json({ Items: [{ Id: "jf-show", Name: "Own Show", ProductionYear: 2020 }] });
    return Response.json({ Items: q.get("Filters") === "IsPlayed" ? jfHistory.played : jfHistory.started });
  }
  const found = /^\/api\/v1\/(movie|tv)\/(\d+)\/recommendations$/.exec(url.pathname);
  if (found) return Response.json({ results: recommended[`${found[1]}/${found[2]}`] ?? [] });
  return Response.json({});
});

async function service(id: string, extra: Partial<typeof schema.services.$inferInsert> = {}) {
  const values = { id, name: id, cat: "stream", icon: "tv", host: `${id}.test`, internalUrl: `http://${id}.test`, active: true, ...extra };
  await db.insert(schema.services).values(values as typeof schema.services.$inferInsert);
  await db.insert(schema.serviceSecrets).values({ serviceId: id, kind: "apiKey", ...encrypt("key"), updatedAt: new Date() }).onConflictDoNothing();
  invalidateRegistryCache();
}

const EMAIL: Record<string, string> = { mia: "mia@x.example", sam: "sam@x.example", nobody: "nobody@x.example" };
function as(id: string, levels: Partial<SectionLevels> = { library: "read", requests: "read" }) {
  vi.mocked(getSessionUser).mockResolvedValue({ id, name: id, email: EMAIL[id], role: "user", groups: ["friends"], levels: { ...NO_LEVELS, ...levels } });
}
const because = () => becauseGET(new Request("http://aerie.test/api/discover/because"));
const row = async () => (await because()).json();
const ids = async () => ((await row())[0]?.items ?? []).map((i: { id: string }) => i.id);
const similar = (kind: string, id: string) => similarGET(new Request(`http://aerie.test/api/media/${kind}/${id}/similar`), { params: Promise.resolve({ kind, id }) });
const asked = () => seen.filter((u) => u.searchParams.get("cmd") === "get_history").map((u) => u.searchParams.get("user_id"));

beforeAll(async () => {
  await ensureDb();
  for (const [id, email] of Object.entries(EMAIL)) await db.insert(schema.users).values({ id, name: id, email, role: "user", createdAt: new Date() });
});

beforeEach(async () => {
  vi.mocked(auth).mockResolvedValue({ user: { email: "x" } } as never);
  history = { "11": { movie: [{ key: "own", days: 1 }], episode: [] }, "22": { movie: [{ key: "other", days: 0 }], episode: [] } };
  recommended = { "movie/101": picks(6), "movie/102": [title(900), title(901), title(902), title(903)], "tv/201": picks(5) };
  jfHistory = { played: [], started: [] };
  down = null;
  seen = [];
  vi.stubGlobal("fetch", fakeFetch);
  await db.delete(schema.serviceVisibility);
  await db.delete(schema.accountLinks);
  await db.delete(schema.services);
  await service("plex");
  await service("tautulli", { cat: "monitor" });
  await service("radarr", { cat: "download" });
  await service("sonarr", { cat: "download" });
  await service("overseerr", { cat: "request" });
  clearTtlCache();
  clearSeriesIds();
  as("mia");
});
afterEach(() => vi.unstubAllGlobals());

describe("/api/discover/because", () => {
  it("goes by the person's own last finished title, and reads nobody else's plays", async () => {
    const [found] = await row();
    expect(found.title).toBe("Own Film");
    expect(found.items.map((i: { id: string }) => i.id)).toEqual(["500", "501", "502", "503", "504", "505"]);
    expect(new Set(asked())).toEqual(new Set(["11"]));
  });

  it("keeps one person's answer from the next one", async () => {
    await row();
    as("sam");
    expect((await row())[0].title).toBe("Other Film");
  });

  it("gives an unmatched account nothing, and asks for no history", async () => {
    as("nobody");
    expect(await row()).toEqual([]);
    expect(asked()).toEqual([]);
  });

  it("counts a movie from 75% and a series from one played episode", async () => {
    history["11"] = { movie: [{ key: "own", days: 1, percent: 74 }, { key: "older", days: 5, percent: 75 }], episode: [] };
    recommended["movie/103"] = picks(4);
    expect((await row())[0].title).toBe("Older Film");
    clearTtlCache();
    history["11"].episode = [{ key: "show", days: 2, percent: 10 }];
    expect((await row())[0].title).toBe("Own Show");
  });

  it("tries the next of the last five when one isn't in the library", async () => {
    history["11"].movie = [{ key: "gone", days: 1 }, { key: "own", days: 2 }];
    expect((await row())[0].title).toBe("Own Film");
  });

  it("looks no further back than 60 days", async () => {
    history["11"].movie = [{ key: "own", days: 61 }];
    expect(await row()).toEqual([]);
  });

  it("leaves out what the person has watched, whoever else did", async () => {
    history["11"] = { movie: [{ key: "own", days: 1 }, { key: "older", days: 300 }], episode: [{ key: "show", days: 200 }] };
    recommended["movie/101"] = [
      title(103, { title: "Older Film", releaseDate: "2022-03-01" }),
      title(201, { mediaType: "tv", name: "Own Show", title: undefined }),
      title(101, { title: "Own Film" }),
      // Sam watched it, Mia didn't.
      title(102, { title: "Other Film", releaseDate: "2023-03-01" }),
      ...picks(3),
    ];
    expect(await ids()).toEqual(["102", "500", "501", "502"]);
  });

  it("sends at most 12, and nothing below four", async () => {
    recommended["movie/101"] = picks(20);
    expect(await ids()).toHaveLength(12);
    clearTtlCache();
    recommended["movie/101"] = picks(3);
    expect(await row()).toEqual([]);
  });

  it("keeps the list for a day, until a request made here", async () => {
    await row();
    recommended["movie/101"] = picks(4);
    expect(await ids()).toHaveLength(6);
    bustBrowseLists();
    expect(await ids()).toHaveLength(4);
  });

  it("goes by Jellyfin too, with the person's own account", async () => {
    await db.delete(schema.services);
    await service("jellyfin");
    await service("radarr", { cat: "download" });
    await service("sonarr", { cat: "download" });
    await service("overseerr", { cat: "request" });
    await db.insert(schema.accountLinks).values({ portalUserId: "mia", jellyfinUserId: "jf-mia" });
    const at = (days: number) => ({ LastPlayedDate: new Date(Date.now() - days * DAY).toISOString() });
    jfHistory = {
      played: [{ Id: "e1", Type: "Episode", SeriesId: "jf-show", SeriesName: "Own Show", UserData: at(3) }],
      started: [
        { Id: "m1", Type: "Movie", Name: "Own Film", ProductionYear: 2024, UserData: { ...at(1), PlayedPercentage: 80 } },
        { Id: "m2", Type: "Movie", Name: "Other Film", ProductionYear: 2023, UserData: { ...at(0), PlayedPercentage: 30 } },
      ],
    };
    expect((await row())[0].title).toBe("Own Film");
    clearTtlCache();
    jfHistory.started = [];
    expect((await row())[0].title).toBe("Own Show");
    expect(seen.filter((u) => u.hostname === "jellyfin.test" && u.searchParams.has("userId")).every((u) => u.searchParams.get("userId") === "jf-mia")).toBe(true);
  });

  it("counts an episode Jellyfin hasn't marked as played, and knows Tautulli's escaped names", async () => {
    history["11"].movie = [{ key: "amp", days: 1 }];
    recommended["movie/104"] = picks(4);
    expect((await row())[0].title).toBe("Salt & Light");

    await db.delete(schema.services);
    await service("jellyfin");
    await service("sonarr", { cat: "download" });
    await service("overseerr", { cat: "request" });
    await db.insert(schema.accountLinks).values({ portalUserId: "mia", jellyfinUserId: "jf-mia" });
    jfHistory = { played: [], started: [{ Id: "e1", Type: "Episode", SeriesId: "jf-show", SeriesName: "Own Show", UserData: { LastPlayedDate: new Date().toISOString(), PlayedPercentage: 10 } }] };
    clearTtlCache();
    expect((await row())[0].title).toBe("Own Show");
  });

  it.each([
    ["the history", /cmd=get_history/],
    ["the recommendations", /recommendations/],
    ["the library", /radarr\.test/],
  ])("shows no row when %s can't be read", async (_name, what) => {
    down = what;
    const res = await because();
    expect(res.status === 200 ? await res.json() : res.status).toEqual(res.status === 200 ? [] : 503);
  });

  it.each([
    [{ library: "read" }],
    [{ requests: "read" }],
  ] as const)("refuses with only %o", async (levels) => {
    as("mia", levels);
    expect((await because()).status).toBe(403);
    expect(asked()).toEqual([]);
  });

  it("refuses without a session", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await because()).status).toBe(401);
  });

  it("names no hidden service to a member", async () => {
    recommended["movie/101"] = picks(4).map((p) => ({ ...p, mediaInfo: { status: 5, serviceUrl: "http://radarr.test/movie/1" } }));
    const groups = await db.select().from(schema.groups);
    await db.insert(schema.serviceVisibility).values(groups.map((g) => ({ serviceId: "radarr", groupName: g.name, visible: false })));
    expect(JSON.stringify(await row())).not.toContain("radarr");
  });
});

describe("/api/media/[kind]/[id]/similar", () => {
  it("lists what goes with a movie, without the movie itself and without reading any history", async () => {
    recommended["movie/101"] = [title(101), ...picks(14)];
    const res = await (await similar("movie", "101")).json();
    expect(res).toHaveLength(12);
    expect(res[0].id).toBe("500");
    expect(asked()).toEqual([]);
  });

  it("finds a series by its TVDB id, from the library's index", async () => {
    expect(await (await similar("series", "900")).json()).toHaveLength(5);
    expect(seen.filter((u) => u.search.includes("tvdbId"))).toEqual([]);
  });

  it("says nothing of requests without requests read", async () => {
    as("mia", { library: "read" });
    recommended["movie/101"] = [title(500, { mediaInfo: { status: 2 } })];
    expect((await (await similar("movie", "101")).json())[0].state).toBeNull();
  });

  it("refuses without library read, without a session, and an address that is none", async () => {
    as("mia", { requests: "write" });
    expect((await similar("movie", "101")).status).toBe(403);
    as("mia");
    expect((await similar("book", "101")).status).toBe(400);
    expect((await similar("movie", "x")).status).toBe(400);
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await similar("movie", "101")).status).toBe(401);
  });

  it("answers 503 when Overseerr fails, and empty without it", async () => {
    down = /recommendations/;
    expect((await similar("movie", "101")).status).toBe(503);
    await db.delete(schema.serviceSecrets);
    invalidateRegistryCache();
    expect(await (await similar("movie", "101")).json()).toEqual([]);
  });
});
