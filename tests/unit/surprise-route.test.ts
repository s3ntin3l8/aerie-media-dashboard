import { describe, it, expect, vi, beforeEach, beforeAll, afterAll, afterEach } from "vitest";

// "Surprise me" through the real route, registry, visibility and account matching, on the in-memory
// database. Only the session and the two media servers (fetch) are stand-ins.
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));

import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { GET } from "@/app/api/discover/surprise/route";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { encrypt } from "@/lib/crypto";
import * as registry from "@/lib/integrations/registry";
import * as seriesIds from "@/lib/media/seriesIds";
import { invalidateRegistryCache } from "@/lib/integrations/registry";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { startUpstream } from "@/scripts/demo/upstream.mjs";

const MOVIES: Record<string, string[]> = { "1": ["Adventure"], "2": ["Drama"], "3": ["Adventure"], "4": ["Comedy"] };

/** What Tautulli knows: per account the finished movies and the series with a play. */
let watched: Record<string, { movie: string[]; episode: string[] }>;
let tautulliDown: string[];
let truncated: boolean;
let seen: URL[];

/** Jellyfin's movies and series, with what each account played. */
let jfItems: { Id: string; Name: string; Type: "Movie" | "Series"; Genres: string[]; playedBy?: string[]; startedBy?: string[]; ProviderIds?: { Tmdb?: string } }[];
let jfRecent: Record<string, unknown[]>;

function tautulliReply(q: URLSearchParams): unknown {
  switch (q.get("cmd")) {
    case "get_users":
      return [
        { user_id: 11, email: "mia@x.example", friendly_name: "Mia" },
        { user_id: 22, email: "sam@x.example", friendly_name: "Sam" },
        // Same name as a member, another address: never matched by name.
        { user_id: 33, email: "other@x.example", friendly_name: "Nameless" },
      ];
    case "get_server_info":
      return { pms_identifier: "srv" };
    case "get_libraries":
      return [{ section_id: "1", section_type: "movie", count: "4" }, { section_id: "2", section_type: "show", count: "2" }];
    case "get_library_media_info":
      return { data: (q.get("section_id") === "1" ? Object.keys(MOVIES) : ["8", "9"]).map((rating_key) => ({ rating_key })) };
    case "get_metadata": {
      const key = q.get("rating_key")!;
      return { rating_key: key, title: `Title ${key}`, year: "2024", duration: "5400000", summary: "About it.", genres: MOVIES[key] ?? ["Crime"], guids: ["imdb://tt1", `tmdb://${key}00`], thumb: `/library/metadata/${key}/thumb/1`, art: `/library/metadata/${key}/art/1` };
    }
    case "get_history": {
      const own = watched[q.get("user_id")!];
      const type = q.get("media_type") as "movie" | "episode";
      const data = (own?.[type] ?? []).map((key, i) => ({ [type === "movie" ? "rating_key" : "grandparent_rating_key"]: key, watched_status: 1, date: 1000 - i }));
      return { recordsFiltered: truncated ? 1_000_000 : data.length, data };
    }
  }
}

function jellyfinReply(url: URL): unknown {
  const q = url.searchParams;
  if (url.pathname === "/Users") return [{ Id: "jf-mia" }, { Id: "jf-sam" }];
  const user = q.get("userId") ?? "";
  if (q.get("Filters") === "IsPlayed") return { Items: jfRecent[user] ?? [] };
  if (q.get("Ids")) return { Items: q.get("Ids")!.split(",").map((Id) => ({ Id, Genres: ["Western"] })) };
  const found = jfItems.filter((i) => i.Type === q.get("IncludeItemTypes"));
  if (q.get("Limit") === "0") return { TotalRecordCount: found.length };
  return {
    Items: found.map(({ playedBy, startedBy, ...i }) => ({ ...i, RunTimeTicks: 54_000_000_000, UserData: user ? { Played: !!playedBy?.includes(user), PlayedPercentage: startedBy?.includes(user) ? 20 : 0 } : undefined })),
  };
}

const fakeFetch = vi.fn(async (input: string | URL) => {
  const url = new URL(String(input));
  seen.push(url);
  if (url.hostname === "tautulli.test") {
    const q = url.searchParams;
    if (tautulliDown.includes(q.get("cmd")!)) return new Response("no", { status: 500 });
    return Response.json({ response: { result: "success", data: tautulliReply(q) ?? null } });
  }
  if (url.hostname === "sonarr.test") return Response.json([{ tvdbId: 7900, tmdbId: 900, title: "Title 9" }, { tvdbId: 7003, title: "New" }]);
  return Response.json(jellyfinReply(url) as object);
});

async function service(id: string, extra: Partial<typeof schema.services.$inferInsert> = {}) {
  const values = { id, name: id[0].toUpperCase() + id.slice(1), cat: "stream", icon: "tv", host: `${id}.test`, internalUrl: `http://${id}.test`, active: true, ...extra };
  await db.insert(schema.services).values(values as typeof schema.services.$inferInsert).onConflictDoUpdate({ target: schema.services.id, set: values as never });
  await db.insert(schema.serviceSecrets).values({ serviceId: id, kind: "apiKey", ...encrypt("key"), updatedAt: new Date() }).onConflictDoNothing();
  invalidateRegistryCache();
}
/** Hide a service from every group. */
const hide = async (serviceId: string) => {
  const groups = await db.select().from(schema.groups);
  await db.insert(schema.serviceVisibility).values(groups.map((g) => ({ serviceId, groupName: g.name, visible: false })));
};
const off = async (id: string) => {
  await db.update(schema.services).set({ active: false }).where(eq(schema.services.id, id));
  invalidateRegistryCache();
};

const EMAIL: Record<string, string> = { mia: "mia@x.example", sam: "sam@x.example", nameless: "nameless@x.example" };
function as(id: string, levels: Partial<SectionLevels> = { library: "read" }, role: "admin" | "user" = "user") {
  vi.mocked(getSessionUser).mockResolvedValue({ id, name: id, email: EMAIL[id], role, groups: ["friends"], levels: { ...NO_LEVELS, ...levels } });
}
const get = (query: string) => GET(new Request(`http://aerie.test/api/discover/surprise?${query}`));
const ask = async (query = "kind=movie") => (await get(query)).json();
/** Every title there is for the person signed in: ask, skipping what was shown, until it starts over. */
async function all(kind = "movie") {
  const ids: string[] = [];
  for (let i = 0; i < 10; i++) {
    const res = await ask(`kind=${kind}&skip=${ids.join(",")}`);
    if (res.status !== "ok" || res.restarted) break;
    ids.push(res.title.id);
  }
  return ids.sort();
}

beforeAll(async () => {
  await ensureDb();
  for (const [id, email] of Object.entries(EMAIL)) await db.insert(schema.users).values({ id, name: id === "nameless" ? "Nameless" : id, email, role: "user", createdAt: new Date() });
});

beforeEach(async () => {
  vi.mocked(auth).mockResolvedValue({ user: { email: "x" } } as never);
  watched = { "11": { movie: ["1"], episode: ["8"] }, "22": { movie: ["2", "3", "4"], episode: [] } };
  tautulliDown = [];
  truncated = false;
  seen = [];
  jfItems = [];
  jfRecent = {};
  vi.stubGlobal("fetch", fakeFetch);
  await db.delete(schema.serviceVisibility);
  await db.delete(schema.accountLinks);
  await db.delete(schema.services);
  await service("tautulli", { cat: "monitor" });
  clearTtlCache();
  as("mia");
});
afterEach(() => vi.unstubAllGlobals());

describe("GET /api/discover/surprise", () => {
  it("needs a session, `library` read and a kind, and reads nothing otherwise", async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as never);
    expect((await get("kind=movie")).status).toBe(401);
    as("mia", { requests: "write", streams: "write" });
    expect((await get("kind=movie")).status).toBe(403);
    as("mia");
    expect((await get("kind=music")).status).toBe(400);
    expect(fakeFetch).not.toHaveBeenCalled();
  });

  it("prefers a genre watched lately, and leaves watched titles out", async () => {
    // Mia finished movie 1 (Adventure): 3 is the other Adventure.
    const res = await get("kind=movie");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(body).toMatchObject({ status: "ok", unwatched: true, restarted: false, title: { id: "a-3", title: "Title 3", year: 2024, runtime: 90, overview: "About it." } });
    expect(body.title.plexUrl).toBe("https://app.plex.tv/desktop#!/server/srv/details?key=%2Flibrary%2Fmetadata%2F3");
    expect(body.title.backdrop).toBe(`/api/artwork?svc=s1&kind=backdrop&ref=${encodeURIComponent("/library/metadata/3/art/1")}`);
    expect(body.title.genres).toBeUndefined();
    expect(await all()).toEqual(["a-2", "a-3", "a-4"]);
    expect(await all("series")).toEqual(["a-9"]);
  });

  it("gives two people their own answer, whatever the browser says", async () => {
    as("sam");
    const res = await ask("kind=movie&user_id=11&userId=mia");
    expect(res.title.id).toBe("a-1");
    as("mia");
    expect(await all()).not.toContain("a-1");
    const asked = seen.filter((u) => u.searchParams.get("cmd") === "get_history").map((u) => u.searchParams.get("user_id"));
    expect(new Set(asked)).toEqual(new Set(["22", "11"]));
  });

  it("goes by an account link before the e-mail address", async () => {
    await db.insert(schema.accountLinks).values({ portalUserId: "mia", tautulliUserId: "22" });
    expect(await all()).toEqual(["a-1"]);
  });

  it("doesn't come back to a title until the others were shown, and never passes ids on", async () => {
    const res = await ask("kind=movie&skip=../x,b-1,a-2,a-4,a-3");
    expect(res).toMatchObject({ restarted: true, title: { id: expect.stringMatching(/^a-[24]$/) } });
    expect(seen.some((u) => /a-2|\.\./.test(u.search))).toBe(false);
  });

  it("repeats the only title there is rather than saying there is none", async () => {
    as("sam");
    expect(await ask("kind=movie&skip=a-1")).toMatchObject({ status: "ok", restarted: true, title: { id: "a-1" } });
  });

  it("suggests any title, without calling it unwatched, when whose history it is can't be told", async () => {
    as("nameless");
    expect(await ask()).toMatchObject({ status: "ok", unwatched: false });
    expect(await all()).toEqual(["a-1", "a-2", "a-3", "a-4"]);
    expect(seen.some((u) => u.searchParams.get("cmd") === "get_history")).toBe(false);
  });

  it("does the same when the history can't be read, or is longer than what was read", async () => {
    tautulliDown = ["get_history"];
    expect(await ask()).toMatchObject({ status: "ok", unwatched: false });
    tautulliDown = [];
    truncated = true;
    clearTtlCache();
    expect(await ask()).toMatchObject({ status: "ok", unwatched: false, title: { id: "a-3" } });
  });

  it("suggests from a history with nothing in it", async () => {
    watched = {};
    expect(await ask()).toMatchObject({ status: "ok", unwatched: true });
  });

  it("says so when nothing is left", async () => {
    watched["11"].movie = ["1", "2", "3", "4"];
    expect(await ask()).toEqual({ status: "none" });
  });

  it("says it can't when the library or every title can't be read", async () => {
    tautulliDown = ["get_library_media_info"];
    expect(await ask()).toEqual({ status: "unavailable" });
    tautulliDown = ["get_metadata"];
    clearTtlCache();
    expect(await ask()).toEqual({ status: "unavailable" });
    tautulliDown = ["get_server_info"];
    clearTtlCache();
    expect(await ask()).toEqual({ status: "unavailable" });
  });

  it("logs why a library couldn't be read, without the key in Tautulli's address", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    tautulliDown = ["get_library_media_info"];
    await ask();
    expect(warn).toHaveBeenCalledWith("[surprise] library not readable: [tautulli] HTTP 500 for http://tautulli.test/api/v2");
    // Something thrown that is no Error is logged as it is.
    tautulliDown = [];
    clearTtlCache();
    const link = vi.spyOn(seriesIds, "withSeriesIds").mockRejectedValueOnce("gone");
    expect(await ask()).toEqual({ status: "unavailable" });
    expect(warn).toHaveBeenLastCalledWith("[surprise] library not readable: gone");
    link.mockRestore();
    warn.mockRestore();
  });

  it("answers `unavailable`, not an error, when the services themselves can't be listed", async () => {
    const list = vi.spyOn(registry, "getServiceConfigs").mockRejectedValueOnce(new Error("db"));
    const res = await get("kind=movie");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "unavailable" });
    list.mockRestore();
  });

  it("stops looking titles up once a slow server has used up the time", async () => {
    let now = 1_000_000;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => (now += 5000));
    try {
      // Every look at the clock is 5s later than the last, so there is time for one title only.
      expect(await ask()).toMatchObject({ status: "ok" });
      // 1 and 8 are what was watched, read for their genres.
      const looked = seen.filter((u) => u.searchParams.get("cmd") === "get_metadata" && !["1", "8"].includes(u.searchParams.get("rating_key")!));
      expect(looked).toHaveLength(1);
    } finally {
      clock.mockRestore();
    }
  });

  it("suggests nothing the person has no watch link for", async () => {
    await service("plex");
    await hide("plex");
    const hidden = await ask();
    expect(hidden).toEqual({ status: "none" });
    expect(fakeFetch).not.toHaveBeenCalled();
    // An admin sees every service, and gets the pictures' real names.
    as("mia", { library: "write" }, "admin");
    expect((await ask()).title.backdrop).toContain("svc=tautulli");
  });
});

describe("the link to a title's page", () => {
  it("goes by the movie's TMDB id, from either library", async () => {
    expect((await ask()).title.tmdbId).toBeGreaterThanOrEqual(200);
    await off("tautulli");
    await service("jellyfin");
    jfItems = [{ Id: "m1", Name: "One", Type: "Movie", Genres: [], ProviderIds: { Tmdb: "55" } }];
    expect((await ask()).title.tmdbId).toBe(55);
    expect(seen.some((u) => u.searchParams.get("Fields")?.includes("ProviderIds"))).toBe(true);
  });

  it("goes by the series' TVDB id, which only Sonarr's list gives", async () => {
    expect((await ask("kind=series")).title.tvdbId).toBeUndefined();
    await service("sonarr", { cat: "automation" });
    expect((await ask("kind=series")).title).toMatchObject({ id: "a-9", tvdbId: 7900 });
    // Without a TMDB id: by its name.
    await off("tautulli");
    await service("jellyfin");
    jfItems = [{ Id: "s3", Name: "New", Type: "Series", Genres: [] }];
    expect((await ask("kind=series")).title.tvdbId).toBe(7003);
  });
});

describe("GET /api/discover/surprise on Jellyfin", () => {
  beforeEach(async () => {
    await off("tautulli");
    await service("jellyfin");
    await db.insert(schema.accountLinks).values({ portalUserId: "mia", jellyfinUserId: "jf-mia" });
    jfItems = [
      { Id: "m1", Name: "One", Type: "Movie", Genres: ["Drama"], playedBy: ["jf-mia"] },
      { Id: "m2", Name: "Two", Type: "Movie", Genres: ["Comedy"] },
      { Id: "m3", Name: "Three", Type: "Movie", Genres: ["Drama"] },
      { Id: "s1", Name: "Begun", Type: "Series", Genres: ["Crime"], startedBy: ["jf-mia"] },
      { Id: "s2", Name: "Lately", Type: "Series", Genres: ["Crime"] },
      { Id: "s3", Name: "New", Type: "Series", Genres: ["Western"] },
    ];
    jfRecent = { "jf-mia": [{ Id: "m1", Genres: ["Drama"] }, { Id: "e1", SeriesId: "s2" }] };
  });

  it("goes by what this person has played", async () => {
    expect(await ask()).toMatchObject({ status: "ok", unwatched: true, title: { id: "b-m3", title: "Three", jellyfinItemId: "m3", runtime: 90 } });
    expect(await all()).toEqual(["b-m2", "b-m3"]);
    // Begun, or one of its episodes among the latest plays: not new.
    expect(await all("series")).toEqual(["b-s3"]);
  });

  it("claims nothing for someone without a linked account", async () => {
    as("sam");
    expect(await ask()).toMatchObject({ status: "ok", unwatched: false });
    expect(await all()).toEqual(["b-m1", "b-m2", "b-m3"]);
  });

  it("is used when Plex's side can't be read", async () => {
    await service("tautulli", { cat: "monitor" });
    tautulliDown = ["get_server_info"];
    expect((await ask()).title.id).toMatch(/^b-/);
  });

  it("is left out for someone who may not see it", async () => {
    await hide("jellyfin");
    expect(await ask()).toEqual({ status: "none" });
  });
});

describe("the demo's library", () => {
  let upstream: { url: string; close(): Promise<void> };
  beforeAll(async () => {
    upstream = await startUpstream({ clock: () => Date.parse("2026-10-15T10:00:00Z") });
  });
  afterAll(() => upstream.close());

  it("always suggests the demo admin the same movie", async () => {
    vi.unstubAllGlobals();
    await db.insert(schema.users).values({ id: "demo", name: "Demo Admin", email: "demo@aerie.invalid", role: "admin", createdAt: new Date() }).onConflictDoNothing();
    await service("tautulli", { cat: "monitor", internalUrl: `${upstream.url}/tautulli` });
    as("demo", { library: "write" }, "admin");
    for (let i = 0; i < 3; i++) {
      clearTtlCache();
      expect(await ask()).toMatchObject({ status: "ok", unwatched: true, title: { title: "Salt Meridian", runtime: 126 } });
    }
  });
});
