import { describe, it, expect, vi, beforeEach, beforeAll, afterEach } from "vitest";

// "Carry on watching" through the real route, registry and account matching, on the in-memory
// database. Only the session and the media servers (fetch) are stand-ins.
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));

import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { GET } from "@/app/api/discover/carry-on/route";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { encrypt } from "@/lib/crypto";
import { invalidateRegistryCache } from "@/lib/integrations/registry";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { CarryOnItem } from "@/lib/media/carryOnTypes";

const HOUR = 3_600_000;
const NOW = Date.now();
const at = (hoursAgo: number) => Math.floor((NOW - hoursAgo * HOUR) / 1000);
const iso = (hoursAgo: number) => new Date(NOW - hoursAgo * HOUR).toISOString();

/** One Tautulli play. `show` makes it an episode. */
interface Play {
  user: number;
  key: string;
  hoursAgo: number;
  percent: number;
  watched?: number;
  show?: string;
}
let plays: Play[];
let activity: Record<string, unknown>[];
let jfResumable: Record<string, unknown[]>;
let jfPlayed: Record<string, unknown[]>;
let jfSessions: unknown[];
let jfShowName: string;
let down: string[];
let plexLibraries: string[] | undefined;
let seen: URL[];

const TITLES: Record<string, string> = { "1": "Lantern Street", "2": "Salt Meridian", "3": "Private Movie", "70": "Harbour Lights" };

function tautulliReply(q: URLSearchParams): unknown {
  switch (q.get("cmd")) {
    case "get_users":
      return [
        { user_id: 11, email: "mia@x.example", is_active: 1, shared_libraries: plexLibraries },
        { user_id: 22, email: "sam@x.example", is_active: 1 },
      ];
    case "get_server_info":
      return { pms_identifier: "srv" };
    case "get_activity":
      return { sessions: activity };
    case "get_metadata": {
      const key = q.get("rating_key")!;
      const show = key === "70";
      return {
        title: TITLES[key] ?? `Episode ${key}`,
        duration: "6000000",
        section_id: 1,
        thumb: `/library/metadata/${key}/thumb/1`,
        guids: show ? ["tmdb://900", "tvdb://7900"] : [`tmdb://${key}00`],
      };
    }
    case "get_history":
      return {
        // Every account's plays, as if the filter were ignored: nobody else's may get through.
        data: plays
          .filter((p) => (p.show ? "episode" : "movie") === q.get("media_type"))
          .map((p) => ({
            user_id: p.user,
            media_type: p.show ? "episode" : "movie",
            rating_key: p.key,
            grandparent_rating_key: p.show ?? "",
            title: TITLES[p.key] ?? `Episode ${p.key}`,
            grandparent_title: p.show ? TITLES[p.show] : "",
            year: 2026,
            parent_media_index: p.show ? 2 : "",
            media_index: p.show ? Number(p.key) - 700 : "",
            percent_complete: p.percent,
            watched_status: p.watched ?? 0,
            date: at(p.hoursAgo),
          })),
      };
  }
}

const fakeFetch = vi.fn(async (input: string | URL) => {
  const url = new URL(String(input));
  seen.push(url);
  const q = url.searchParams;
  if (url.hostname === "tautulli.test") {
    if (down.includes("tautulli") || down.includes(q.get("cmd")!)) return new Response("no", { status: 500 });
    return Response.json({ response: { result: "success", data: tautulliReply(q) ?? null } });
  }
  if (down.includes("jellyfin")) return new Response("no", { status: 500 });
  if (url.pathname === "/Users") return Response.json([{ Id: "jf-mia" }, { Id: "jf-sam" }]);
  if (url.pathname === "/Sessions") return Response.json(jfSessions);
  if (q.get("Ids")) return Response.json({ Items: [{ Id: "jf-show", Name: jfShowName, ProviderIds: { Tmdb: "900" } }] });
  const list = q.get("Filters") === "IsResumable" ? jfResumable : jfPlayed;
  return Response.json({ Items: list[q.get("userId")!] ?? [] });
});

const jfMovie = (id: string, name: string, hoursAgo: number, percent: number, extra: object = {}) => ({
  Id: id,
  Name: name,
  Type: "Movie",
  ProductionYear: 2026,
  RunTimeTicks: 60_000_000_000,
  UserData: { PlayedPercentage: percent, LastPlayedDate: iso(hoursAgo) },
  ...extra,
});

async function service(id: string) {
  const values = { id, name: id, cat: "stream", icon: "tv", host: `${id}.test`, internalUrl: `http://${id}.test`, active: true };
  await db.insert(schema.services).values(values as typeof schema.services.$inferInsert);
  await db.insert(schema.serviceSecrets).values({ serviceId: id, kind: "apiKey", ...encrypt("key"), updatedAt: new Date() }).onConflictDoNothing();
  invalidateRegistryCache();
}
async function jellyfinToo() {
  await service("jellyfin");
  await db.insert(schema.accountLinks).values({ portalUserId: "mia", jellyfinUserId: "jf-mia" });
}

function as(id: string, levels: Partial<SectionLevels> = { library: "read" }, role: "admin" | "user" = "user") {
  vi.mocked(getSessionUser).mockResolvedValue({ id, name: id, email: `${id}@x.example`, role, groups: ["friends"], levels: { ...NO_LEVELS, ...levels } });
}
const get = () => GET(new Request("http://aerie.test/api/discover/carry-on"));
const ask = async (): Promise<CarryOnItem[]> => (await get()).json();
const titles = async () => (await ask()).map((i) => i.title);

beforeAll(async () => {
  await ensureDb();
  for (const id of ["mia", "sam", "nameless"]) await db.insert(schema.users).values({ id, name: id, email: `${id}@x.example`, role: "user", createdAt: new Date() });
});

beforeEach(async () => {
  vi.mocked(auth).mockResolvedValue({ user: { email: "x" } } as never);
  plays = [
    { user: 11, key: "1", hoursAgo: 5, percent: 40 },
    { user: 22, key: "3", hoursAgo: 1, percent: 50 },
  ];
  activity = [];
  jfResumable = {};
  jfPlayed = {};
  jfSessions = [];
  jfShowName = "Harbour Lights";
  down = [];
  plexLibraries = undefined;
  seen = [];
  vi.stubGlobal("fetch", fakeFetch);
  await db.delete(schema.accountLinks);
  await db.delete(schema.services);
  await service("plex");
  await service("tautulli");
  clearTtlCache();
  as("mia");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GET /api/discover/carry-on", () => {
  it("needs a session and `library` read, and reads nothing otherwise", async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as never);
    expect((await get()).status).toBe(401);
    as("mia", { requests: "write", streams: "write" });
    expect((await get()).status).toBe(403);
    expect(fakeFetch).not.toHaveBeenCalled();
  });

  it("sends the person's own unfinished title, with neutral artwork for a member", async () => {
    const res = await get();
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual([
      {
        id: "plex-1",
        kind: "movie",
        title: "Lantern Street",
        year: 2026,
        tmdbId: 100,
        art: `/api/artwork?svc=s1&ref=${encodeURIComponent("/library/metadata/1/thumb/1")}`,
        percent: 40,
        minutesLeft: 60,
        plexUrl: "https://app.plex.tv/desktop#!/server/srv/details?key=%2Flibrary%2Fmetadata%2F1",
      },
    ]);
    const read = seen.filter((u) => u.searchParams.get("cmd") === "get_history");
    expect(read.map((u) => u.searchParams.get("user_id"))).toEqual(["11", "11"]);
    as("sam");
    expect(await titles()).toEqual(["Private Movie"]);
  });

  it("reads the names Tautulli sends escaped", async () => {
    TITLES["4"] = "Ember &amp; Static";
    plays = [{ user: 11, key: "4", hoursAgo: 1, percent: 40 }];
    expect(await titles()).toEqual(["Ember & Static"]);
  });

  it("leaves out what was finished, only tried, older than 30 days or outside the shared libraries", async () => {
    plays = [
      { user: 11, key: "1", hoursAgo: 1, percent: 95, watched: 1 },
      // an earlier, unfinished play of the same movie doesn't count
      { user: 11, key: "1", hoursAgo: 2, percent: 40 },
      { user: 11, key: "2", hoursAgo: 3, percent: 4 },
      { user: 11, key: "3", hoursAgo: 31 * 24, percent: 40 },
    ];
    expect(await ask()).toEqual([]);
    plays = [{ user: 11, key: "1", hoursAgo: 5, percent: 40 }];
    plexLibraries = ["2"];
    clearTtlCache();
    expect(await ask()).toEqual([]);
  });

  it("leaves out the title that is playing now, but not what somebody else is playing", async () => {
    activity = [{ user_id: 22, media_type: "movie", rating_key: "1", title: "Lantern Street" }];
    expect(await titles()).toEqual(["Lantern Street"]);
    // The history is kept for a minute, what is playing is not.
    activity = [{ user_id: 11, media_type: "movie", rating_key: "1", title: "Lantern Street" }];
    expect(await titles()).toEqual([]);
    expect(seen.filter((u) => u.searchParams.get("cmd") === "get_history")).toHaveLength(2);
  });

  it("shows one entry per series: the episode played last", async () => {
    plays = [
      { user: 11, key: "704", show: "70", hoursAgo: 9, percent: 30 },
      { user: 11, key: "705", show: "70", hoursAgo: 2, percent: 62 },
    ];
    expect(await ask()).toMatchObject([{ title: "Harbour Lights", kind: "series", season: 2, episode: 5, tvdbId: 7900, minutesLeft: 38 }]);
    // A later episode watched to the end: nothing of the series is left.
    plays.push({ user: 11, key: "706", show: "70", hoursAgo: 1, percent: 97, watched: 1 });
    clearTtlCache();
    expect(await ask()).toEqual([]);
    // The series playing now, whichever episode.
    plays.pop();
    activity = [{ user_id: 11, media_type: "episode", rating_key: "709", grandparent_rating_key: "70", grandparent_title: "Harbour Lights" }];
    clearTtlCache();
    expect(await ask()).toEqual([]);
  });

  it("takes Jellyfin's resumable titles too, newest first and six at most", async () => {
    await jellyfinToo();
    jfResumable["jf-mia"] = [
      jfMovie("a", "Fourth Ferry", 1, 25),
      { ...jfMovie("e", "Ice", 2, 50), Type: "Episode", SeriesId: "jf-show", SeriesName: "Harbour Lights", ParentIndexNumber: 1, IndexNumber: 4 },
      jfMovie("old", "Old", 31 * 24, 25),
      jfMovie("tried", "Tried", 1, 2),
    ];
    const items = await ask();
    expect(items.map((i) => i.title)).toEqual(["Fourth Ferry", "Harbour Lights", "Lantern Street"]);
    expect(items[0]).toMatchObject({ jellyfinItemId: "a", minutesLeft: 75, percent: 25 });
    expect(items[1]).toMatchObject({ jellyfinItemId: "e", season: 1, episode: 4, tmdbId: 900 });
    expect(items[0].plexUrl).toBeUndefined();
    expect(seen.filter((u) => u.hostname === "jellyfin.test" && u.searchParams.has("userId")).every((u) => u.searchParams.get("userId") === "jf-mia")).toBe(true);
    jfResumable["jf-mia"] = Array.from({ length: 8 }, (_, i) => jfMovie(`m${i}`, `Movie ${i}`, 1 + i, 25));
    plays = [];
    clearTtlCache();
    expect(await titles()).toEqual(["Movie 0", "Movie 1", "Movie 2", "Movie 3", "Movie 4", "Movie 5"]);
  });

  it("drops what was finished later on the other server, or is playing there", async () => {
    await jellyfinToo();
    jfPlayed["jf-mia"] = [jfMovie("x", "Lantern Street", 1, 0, { ProviderIds: { Tmdb: "100" } })];
    expect(await ask()).toEqual([]);
    // Finished there before it was stopped here: it is being watched again.
    jfPlayed["jf-mia"] = [jfMovie("x", "Lantern Street", 10, 0, { ProviderIds: { Tmdb: "100" } })];
    clearTtlCache();
    expect(await titles()).toEqual(["Lantern Street"]);
    jfSessions = [{ UserId: "jf-mia", NowPlayingItem: jfMovie("x", "Lantern Street", 0, 0) }];
    expect(await ask()).toEqual([]);
  });

  it("knows a series finished on Jellyfin by its TMDB id, whatever it is called there", async () => {
    await jellyfinToo();
    plays = [{ user: 11, key: "705", show: "70", hoursAgo: 5, percent: 40 }];
    jfPlayed["jf-mia"] = [{ ...jfMovie("f", "Ice", 1, 0), Type: "Episode", SeriesId: "jf-show", SeriesName: "Les Lumières du port" }];
    jfShowName = "Les Lumières du port";
    expect(await ask()).toEqual([]);
  });

  it("keeps the other server's titles when one fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await jellyfinToo();
    jfResumable["jf-mia"] = [jfMovie("a", "Fourth Ferry", 1, 25)];
    down = ["get_history"];
    expect(await titles()).toEqual(["Fourth Ferry"]);
    down = ["jellyfin"];
    clearTtlCache();
    expect(await titles()).toEqual(["Lantern Street"]);
    down = ["jellyfin", "tautulli"];
    clearTtlCache();
    expect(await ask()).toEqual([]);
  });

  it("sends nothing to someone whose account isn't known, and reads no history for them", async () => {
    as("nameless", { library: "write" }, "admin");
    expect(await ask()).toEqual([]);
    expect(seen.map((u) => u.searchParams.get("cmd"))).toEqual(["get_users"]);
  });
});
