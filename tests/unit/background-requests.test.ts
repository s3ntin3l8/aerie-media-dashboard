// The `requests` job with its real reads against a real database: only fetch, the stored
// credentials and the sending are stubbed.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { eq } from "drizzle-orm";
import { rmSync } from "node:fs";

// A file, not :memory:, so that a restart (new modules, new connection) finds the same database.
const databaseUrl = vi.hoisted(() => {
  const url = `file:${process.env.TMPDIR ?? "/tmp"}/aerie-requests-${process.pid}-${Date.now()}.db`;
  process.env.DATABASE_URL = url;
  vi.resetModules();
  return url;
});
const services = vi.hoisted(() => ({ on: ["overseerr", "tautulli", "jellyfin"] as string[] }));
vi.mock("@/lib/integrations/registry", async (original) => ({
  ...(await original<object>()),
  getServiceConfigs: vi.fn(async () => services.on.map((id) => ({ id, active: true }))),
  getServiceSecret: vi.fn(async (id: string) => (services.on.includes(id) ? "key" : null)),
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `http://${id}.test`, apiKey: "key", insecureTls: false })),
}));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
const notify = vi.hoisted(() => vi.fn());
vi.mock("@/lib/notifications/send", () => ({ notify }));

import { requestsJob, OLDER_PER_RUN } from "@/lib/background/requests";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";

const START = new Date("2026-10-15T10:00:00Z").getTime();
const MIN = 60_000;
const DAY = 86_400_000;

// ── The upstream ────────────────────────────────────────────
interface Req {
  id: number;
  type: "movie" | "tv";
  status: number;
  by: number;
  tmdbId: number;
  media: number;
  seasons?: number[];
  created: number;
  is4k?: boolean;
  modifiedBy?: number;
  plex?: boolean;
  jellyfin?: boolean;
  tvdb?: boolean;
}
let list: Req[];
/** Not in the newest page, but still there. */
let older: Req[];
let down: Set<string>;
/** `season → episode → when added` of each show. */
let library: Map<number, Map<number, Map<number, number>>>;
let seasonDone: Set<string>;
/** The series Sonarr lists, and those Overseerr has no media server key for. */
let shelf: number[];
let noKeys: Set<number>;
let feed: { show: number; at: number }[];
let reads: string[];

const TITLES: Record<number, string> = { 1: "Night Tram to Veldt", 2: "Copper Hollow", 3: "The Paper Harbour" };
const accounts = [
  { id: 1, email: "admin@example.test" },
  { id: 2, email: "sofia@example.test" },
  { id: 3, email: "milo@example.test" },
  { id: 4, email: "shared@example.test" },
];

const raw = (r: Req) => ({
  id: r.id,
  type: r.type,
  status: r.status,
  is4k: r.is4k,
  createdAt: new Date(r.created).toISOString(),
  seasons: r.seasons?.map((seasonNumber) => ({ seasonNumber })),
  requestedBy: { id: r.by, displayName: `Account ${r.by}` },
  modifiedBy: r.modifiedBy ? { id: r.modifiedBy } : null,
  media: {
    status: r.is4k ? 2 : r.media,
    status4k: r.is4k ? r.media : 1,
    tmdbId: r.tmdbId,
    ...(r.type === "tv" && r.tvdb !== false ? { tvdbId: 70_000 + r.tmdbId } : {}),
    ...(r.plex !== false ? { ratingKey: `${r.tmdbId}00` } : {}),
    ...(r.jellyfin ? { jellyfinMediaId: `jf${r.tmdbId}` } : {}),
  },
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

async function upstream(input: string): Promise<Response> {
  const url = new URL(input);
  const host = url.hostname.split(".")[0];
  const path = url.pathname;
  reads.push(`${host}${path}${url.searchParams.get("cmd") ?? ""}`);
  if (down.has(host)) return json({}, 502);
  if (host === "overseerr") {
    if (path === "/api/v1/user") return json({ pageInfo: { results: accounts.length }, results: accounts });
    if (path === "/api/v1/issue") return json({ results: [] });
    if (path === "/api/v1/request") return down.has("list") ? json({}) : json({ results: list.map(raw) });
    const one = /\/request\/(\d+)$/.exec(path);
    if (one) {
      if (down.has("one")) return json({}, 500);
      const found = [...list, ...older].find((r) => r.id === Number(one[1]));
      return found ? json(raw(found)) : json({}, 404);
    }
    const media = /\/(tv|movie)\/(\d+)$/.exec(path)!;
    if (down.has("titles")) return json({}, 500);
    const id = Number(media[2]);
    return json({
      title: TITLES[id],
      seasons: [1, 2].map((n) => ({ seasonNumber: n, episodeCount: 4 })),
      mediaInfo: {
        ...(noKeys.has(id) ? {} : { ratingKey: `${id}00` }),
        seasons: [1, 2].map((n) => ({ seasonNumber: n, status: seasonDone.has(`${id}:${n}`) ? 5 : 4 })),
      },
    });
  }
  if (host === "sonarr") {
    const wanted = url.searchParams.get("tvdbId");
    return json(shelf.map((id) => ({ tvdbId: 70_000 + id, tmdbId: id, title: TITLES[id] })).filter((s) => !wanted || s.tvdbId === Number(wanted)));
  }
  if (host === "tautulli") {
    if (url.searchParams.get("cmd") === "get_recently_added") {
      return json({ response: { data: { recently_added: feed.map((f) => ({ media_type: "episode", title: "Episode", grandparent_title: "x", grandparent_rating_key: `${f.show}00`, added_at: String(f.at / 1000) })) } } });
    }
    const key = url.searchParams.get("rating_key")!;
    const show = library.get(Number(key.slice(0, -2)))!;
    if (url.searchParams.get("media_type") === "show") {
      return json({ response: { result: "success", data: { children_list: [...show.keys()].map((n) => ({ media_type: "season", media_index: String(n), rating_key: `${key.slice(0, -2)}0${n}` })) } } });
    }
    const real = [...library].find(([id]) => key.startsWith(`${id}0`))!;
    const episodes = real[1].get(Number(key.slice(`${real[0]}0`.length)))!;
    return json({ response: { data: { children_list: [...episodes].map(([n, at]) => ({ media_type: "episode", media_index: String(n), added_at: String(at / 1000) })) } } });
  }
  // jellyfin
  if (path === "/Items" && url.searchParams.get("ParentId")) {
    const show = library.get(Number(url.searchParams.get("ParentId")!.slice(2)))!;
    return json({ Items: [...show].flatMap(([season, eps]) => [...eps].map(([n, at]) => ({ ParentIndexNumber: season, IndexNumber: n, DateCreated: new Date(at).toISOString() }))) });
  }
  return json({ Items: [] });
}

// ── Running ─────────────────────────────────────────────────
let now = START;
const at = (ms: number) => {
  now = ms;
  vi.setSystemTime(ms);
};
const run = (job = requestsJob) => job.run(new AbortController().signal);
const after = async (minutes: number, job = requestsJob) => {
  at(now + minutes * MIN);
  clearTtlCache();
  await run(job);
};
const sent = () => notify.mock.calls.map(([m]) => ({ to: [...m.userIds].sort(), kind: m.kind, title: m.title, body: m.body, url: m.url }));
const titles = () => sent().map((m) => m.title);

const request = (over: Partial<Req> & { id: number }): Req => ({ type: "movie", status: 1, by: 2, tmdbId: 1, media: 2, created: now, ...over });
const show = (over: Partial<Req> & { id: number }): Req => request({ type: "tv", tmdbId: 2, seasons: [2], status: 2, media: 3, ...over });
const add = (tmdbId: number, season: number, ...episodes: number[]) => {
  const seasons = library.get(tmdbId) ?? new Map<number, Map<number, number>>();
  const have = seasons.get(season) ?? new Map<number, number>();
  for (const n of episodes) have.set(n, now);
  library.set(tmdbId, seasons.set(season, have));
};

beforeAll(async () => {
  await ensureDb();
  const person = { createdAt: new Date(START) };
  await db.insert(schema.groups).values([{ name: "t-watchers" }, { name: "t-deciders" }, { name: "t-guests" }]).onConflictDoNothing();
  await db.insert(schema.sectionPermissions).values([
    { groupName: "t-watchers", section: "requests", level: "write" },
    { groupName: "t-watchers", section: "library", level: "read" },
    { groupName: "t-deciders", section: "approvals", level: "write" },
    { groupName: "t-guests", section: "requests", level: "write" },
  ]);
  await db.insert(schema.users).values([
    { ...person, id: "admin", name: "Admin", email: "admin@example.test", role: "admin" },
    { ...person, id: "sofia", name: "Sofia", email: "Sofia@example.test", role: "user", groups: ["t-watchers"] },
    { ...person, id: "milo", name: "Milo", email: "milo@example.test", role: "user", groups: ["t-guests"] },
    { ...person, id: "helper", name: "Helper", email: "helper@example.test", role: "user", groups: ["t-deciders"] },
  ]);
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(START);
  clearTtlCache();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(upstream));
  await db.delete(schema.backgroundState);
  await db.delete(schema.requestDecisions);
  await db.delete(schema.accountLinks);
  services.on = ["overseerr", "tautulli", "jellyfin"];
  list = [];
  older = [];
  down = new Set();
  library = new Map();
  seasonDone = new Set();
  shelf = [1, 2, 3];
  noKeys = new Set();
  await db.delete(schema.seriesFollows);
  feed = [];
  reads = [];
  notify.mockReset().mockResolvedValue({ sent: 1, removed: 0, failed: 0, skipped: 0 });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
afterAll(() => rmSync(databaseUrl.replace("file:", ""), { force: true }));

/** The first run, with whatever is there already. */
const started = async () => {
  await run();
  at(now + MIN);
};

describe("the first run", () => {
  it("only records what is there", async () => {
    at(START - DAY);
    add(2, 2, 1, 2);
    at(START);
    list = [request({ id: 1 }), request({ id: 2, status: 2, media: 5 }), request({ id: 3, status: 3 }), show({ id: 4 })];
    await run();
    await after(30);
    await after(30);
    expect(notify).not.toHaveBeenCalled();
  });

  it("records nothing while Overseerr doesn't answer", async () => {
    down.add("overseerr");
    await expect(run()).rejects.toThrow();
    down.clear();
    list = [request({ id: 1 })];
    await after(1);
    expect(notify).not.toHaveBeenCalled();
  });

  it("does nothing without Overseerr", async () => {
    services.on = [];
    await run();
    expect(reads).toEqual([]);
  });
});

describe("a call that fails", () => {
  beforeEach(started);

  it("is logged without the key in its address", async () => {
    list = [show({ id: 9 })];
    down.add("tautulli");
    await run();
    const logged = vi.mocked(console.warn).mock.calls.flat().join("\n");
    expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes("tautulli.test/api/v2?apikey=key"))).toBe(true);
    expect(logged).toContain("[tautulli] HTTP 502 for http://tautulli.test/api/v2");
    expect(logged).not.toContain("apikey");
  });
});

describe("a new request", () => {
  beforeEach(started);

  it("goes to everyone who can approve, but not to who asked, and opens it", async () => {
    list = [request({ id: 9 }), show({ id: 10, status: 1, by: 1 })];
    await run();
    expect(sent()).toEqual([
      { to: ["admin", "helper"], kind: "approvals", url: "/requests?request=os-9", title: "Sofia would like to watch Night Tram to Veldt", body: "It needs an OK. Tap to approve or decline." },
      { to: ["helper"], kind: "approvals", url: "/requests?request=os-10", title: "Admin would like to watch Copper Hollow", body: "Season 2. It needs an OK. Tap to approve or decline." },
    ]);
    await after(5);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("names an account without a person as Overseerr does", async () => {
    list = [request({ id: 9, by: 77, seasons: undefined })];
    await run();
    expect(titles()).toEqual(["Account 77 would like to watch Night Tram to Veldt"]);
  });

  it("is told once, also across a restart", async () => {
    list = [request({ id: 9 })];
    await run();
    // Nothing but the database is left.
    vi.stubEnv("DATABASE_URL", databaseUrl);
    vi.resetModules();
    const { requestsJob: restarted } = await import("@/lib/background/requests");
    await after(5, restarted);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("is tried again when the title or the sending fails", async () => {
    list = [request({ id: 9 })];
    down.add("titles");
    await run();
    down.clear();
    notify.mockRejectedValueOnce(new Error("no database"));
    await after(1);
    await after(1);
    await after(1);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("is only recorded when it is old", async () => {
    list = [request({ id: 9, created: START - 40 * DAY }), request({ id: 10, created: START - DAY })];
    await run();
    expect(notify).not.toHaveBeenCalled();
  });
});

describe("a decision", () => {
  beforeEach(async () => {
    list = [request({ id: 9 })];
    await started();
  });
  const decide = (over: Partial<Req>) => Object.assign(list[0], over);
  const record = (decision: "approved" | "declined", byUserId: string, reason: string | null = null) =>
    db.insert(schema.requestDecisions).values({ requestId: 9, decision, reason, byUserId, at: new Date(now) });

  it("tells who asked that it was approved, also when made in Overseerr", async () => {
    decide({ status: 2, media: 3, modifiedBy: 1 });
    await run();
    await after(5);
    expect(sent()).toEqual([{ to: ["sofia"], kind: "requests", url: "/requests?view=yours", title: "Night Tram to Veldt was approved", body: "You’ll hear from us when it’s ready." }]);
  });

  it("gives the reason of a decline made here, and none for one made in Overseerr", async () => {
    await record("declined", "helper", "Already on the shelf.");
    decide({ status: 3 });
    await run();
    expect(sent()[0]).toMatchObject({ title: "Night Tram to Veldt was declined", body: "Already on the shelf.", url: "/requests?view=yours" });
    list = [request({ id: 10, status: 1 })];
    await after(1);
    list[0].status = 3;
    notify.mockClear();
    await after(1);
    expect(sent()[0]).toMatchObject({ body: "Tap to see your requests." });
  });

  it("says approved only once a failed one works, and never twice", async () => {
    decide({ status: 4 });
    await run();
    expect(notify).not.toHaveBeenCalled();
    decide({ status: 2 });
    await after(1);
    decide({ status: 4 });
    await after(1);
    decide({ status: 2 });
    await after(1);
    expect(titles()).toEqual(["Night Tram to Veldt was approved"]);
  });

  it("says nothing about one's own decision", async () => {
    await record("approved", "sofia");
    decide({ status: 2 });
    await run();
    expect(notify).not.toHaveBeenCalled();
  });

  it("says nothing about one's own decision made in Overseerr", async () => {
    decide({ status: 3, modifiedBy: 2 });
    await run();
    expect(notify).not.toHaveBeenCalled();
  });

  it("goes by Aerie's record when Overseerr names the API key's account", async () => {
    await record("approved", "helper");
    decide({ status: 2, modifiedBy: 2 });
    await run();
    expect(titles()).toEqual(["Night Tram to Veldt was approved"]);
  });

  it("only says ready when it went from waiting to ready between two runs", async () => {
    at(START + DAY);
    decide({ status: 2, media: 5 });
    await run();
    expect(sent()).toEqual([{ to: ["sofia"], kind: "requests", url: "/library/movie/1", title: "Night Tram to Veldt is ready", body: "You asked for it yesterday. Tap to watch." }]);
  });

  it("says ready once, when the media server has it and not before", async () => {
    decide({ status: 2, media: 3 });
    await run();
    await after(60);
    decide({ status: 5, media: 5 });
    await after(1);
    decide({ media: 3 });
    await after(1);
    decide({ media: 5 });
    await after(1);
    expect(titles()).toEqual(["Night Tram to Veldt was approved", "Night Tram to Veldt is ready"]);
  });
});

describe("a request seen for the first time", () => {
  beforeEach(started);

  it("doesn't say approved when it was approved by itself", async () => {
    list = [request({ id: 9, status: 2, media: 3 })];
    await run();
    expect(notify).not.toHaveBeenCalled();
    list[0].media = 5;
    await after(5);
    expect(titles()).toEqual(["Night Tram to Veldt is ready"]);
  });

  it("names every season asked for", async () => {
    list = [show({ id: 9, status: 3, seasons: [1, 2] }), show({ id: 10, status: 1, seasons: [1, 2, 3] })];
    await run();
    expect(sent().map((m) => m.title)).toEqual(["Copper Hollow was declined", "Sofia would like to watch Copper Hollow"]);
    expect(sent()[1].body).toMatch(/^Seasons 1, 2 and 3\. /);
  });

  it("sends what is still true after a long outage", async () => {
    list = [request({ id: 9, status: 2, media: 5 }), request({ id: 10, status: 3 })];
    at(now + 3 * DAY);
    await run();
    expect(titles()).toEqual(["Night Tram to Veldt is ready", "Night Tram to Veldt was declined"]);
  });

  it("opens one's requests without a library, and watches 4K by its own state", async () => {
    list = [request({ id: 9, status: 2, media: 5, by: 3, is4k: true })];
    await run();
    expect(sent()[0]).toMatchObject({ to: ["milo"], url: "/requests?view=yours", body: "You asked for it today." });
  });

  it("sends nothing without a match", async () => {
    accounts.push({ id: 5, email: "shared@example.test" });
    onTestFinished(() => void accounts.pop());
    await db.insert(schema.users).values({ id: "shared", name: "Shared", email: "shared@example.test", role: "user", groups: ["t-watchers"], createdAt: new Date(START) });
    onTestFinished(async () => void (await db.delete(schema.users).where(eq(schema.users.id, "shared"))));
    // The accounts were read by the first run.
    clearTtlCache();
    await db.insert(schema.accountLinks).values([
      { portalUserId: "sofia", overseerrUserId: "3" },
      { portalUserId: "admin", overseerrUserId: "3" },
    ]);
    // Two people linked to one account, two accounts with one address, and nobody at all.
    list = [3, 4, 5, 99].map((by, i) => request({ id: 20 + i, status: 3, by }));
    await run();
    expect(notify).not.toHaveBeenCalled();
  });

  it("follows the stored link before the address", async () => {
    await db.insert(schema.accountLinks).values({ portalUserId: "milo", overseerrUserId: "2" });
    list = [request({ id: 9, status: 3 })];
    await run();
    expect(sent()[0].to).toEqual(["milo"]);
    expect(reads.filter((r) => r === "overseerr/api/v1/user")).toHaveLength(1);
  });
});

describe("an incomplete answer", () => {
  beforeEach(async () => {
    list = [request({ id: 9 })];
    await started();
  });

  it("keeps a request that left the newest ones and reads it by itself", async () => {
    older = [{ ...list[0], status: 2, media: 5 }];
    list = [];
    down.add("one");
    await run();
    expect(notify).not.toHaveBeenCalled();
    down.clear();
    await after(1);
    expect(titles()).toEqual(["Night Tram to Veldt is ready"]);
  });

  it("changes nothing for a list without results", async () => {
    list = [];
    down.add("list");
    await expect(run()).rejects.toThrow();
    down.clear();
    expect(notify).not.toHaveBeenCalled();
  });

  it("reads only so many older ones at a time", async () => {
    list = Array.from({ length: OLDER_PER_RUN + 5 }, (_, i) => request({ id: 100 + i }));
    await after(1);
    older = list;
    list = [];
    reads = [];
    await after(1);
    expect(reads.filter((r) => /\/request\/\d+$/.test(r))).toHaveLength(OLDER_PER_RUN);
  });

  it("forgets a deleted request, and old closed ones", async () => {
    list = [request({ id: 9 }), request({ id: 10, status: 3 })];
    await after(1);
    list = [];
    const keys = async () => (await db.select().from(schema.backgroundState)).map((r) => r.key).filter((k) => k.startsWith("requests:r:"));
    await after(1);
    expect(await keys()).toEqual(["requests:r:10"]);
    await after(31 * 24 * 60);
    expect(await keys()).toEqual([]);
  });
});

describe("new episodes", () => {
  beforeEach(async () => {
    list = [show({ id: 4 })];
    at(START - DAY);
    add(2, 2, 1);
    at(START);
    await started();
  });

  it("collects what arrives and sends one message when it is quiet", async () => {
    add(2, 2, 2);
    await after(30);
    add(2, 2, 3, 4);
    feed = [{ show: 2, at: now }];
    await after(5);
    await after(5);
    expect(notify).not.toHaveBeenCalled();
    await after(6);
    expect(sent()).toEqual([{ to: ["sofia"], kind: "requests", url: "/library/series/70002", title: "Copper Hollow, season 2: 3 new episodes", body: "Tap to watch." }]);
    await after(60);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("holds a steady trickle no longer than an hour", async () => {
    for (let n = 2; n <= 12; n++) {
      add(2, 2, n);
      feed = [{ show: 2, at: now }];
      await after(6);
      if (notify.mock.calls.length) break;
    }
    expect(titles()).toEqual([expect.stringMatching(/^Copper Hollow, season 2: \d+ new episodes$/)]);
  });

  it("sends one a day for a season and counts the rest into the next", async () => {
    add(2, 2, 2);
    await after(30);
    await after(11);
    add(2, 2, 3);
    await after(30);
    await after(11);
    add(2, 2, 4);
    await after(30);
    await after(11);
    expect(titles()).toEqual(["Copper Hollow, season 2: 1 new episode"]);
    await after(24 * 60);
    expect(titles()).toEqual(["Copper Hollow, season 2: 1 new episode", "Copper Hollow, season 2: 2 new episodes"]);
  });

  it("keeps what waits across a restart", async () => {
    add(2, 2, 2);
    await after(30);
    // Nothing but the database is left.
    vi.stubEnv("DATABASE_URL", databaseUrl);
    vi.resetModules();
    const { requestsJob: restarted } = await import("@/lib/background/requests");
    await after(11, restarted);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("says once per person, whoever asked twice, and only for the season asked for", async () => {
    list.push(show({ id: 5, by: 2 }), show({ id: 6, by: 3, seasons: [2], created: now }), show({ id: 7, by: 1, seasons: [1] }));
    await run();
    add(2, 2, 2);
    await after(30);
    await after(11);
    expect(sent().map((m) => [m.to, m.url])).toEqual([
      [["sofia"], "/library/series/70002"],
      [["milo"], "/requests?view=yours"],
    ]);
  });

  it("doesn't repeat to some when sending to the others fails", async () => {
    list.push(show({ id: 6, by: 3 }));
    await run();
    add(2, 2, 2);
    await after(30);
    notify.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("no database"));
    await after(11);
    await after(1);
    expect(sent().map((m) => m.to)).toEqual([["sofia"], ["milo"]]);
  });

  it("is quiet while the media server can't be read, and doesn't lose the news", async () => {
    add(2, 2, 2);
    down.add("tautulli");
    await after(30);
    await after(30);
    down.clear();
    await after(1);
    await after(11);
    expect(titles()).toEqual(["Copper Hollow, season 2: 1 new episode"]);
  });

  it("waits for the title and tries again after a failed send", async () => {
    add(2, 2, 2);
    await after(30);
    down.add("titles");
    await after(11);
    down.clear();
    notify.mockRejectedValueOnce(new Error("no database"));
    await after(1);
    await after(1);
    await after(1);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("says a season is ready when all of it arrives at once", async () => {
    list.push(show({ id: 5, tmdbId: 3, seasons: [1], created: now }));
    library.set(3, new Map([[1, new Map()]]));
    await run();
    at(now + MIN);
    add(3, 1, 1, 2, 3, 4);
    seasonDone.add("3:1");
    feed = [{ show: 3, at: now }];
    await after(4);
    await after(11);
    expect(titles()).toEqual(["The Paper Harbour, season 1 is ready"]);
  });

  it("tells what arrived during an outage, but not what was there before someone asked", async () => {
    add(3, 1, 1);
    at(now + DAY);
    list.push(show({ id: 5, tmdbId: 3, seasons: [1], by: 3, created: now }));
    at(now + MIN);
    add(3, 1, 2);
    at(now + DAY);
    await run();
    await after(11);
    expect(titles()).toEqual(["The Paper Harbour, season 1: 1 new episode"]);
  });

  it("reads Jellyfin where Plex has no record", async () => {
    list = [show({ id: 8, plex: false, jellyfin: true, tvdb: false })];
    await after(1);
    add(2, 2, 2);
    await after(30);
    await after(11);
    expect(sent().map((m) => m.url)).toEqual(["/requests?view=yours"]);
  });

  it("reads nothing without a media server, and forgets a series nobody asked for", async () => {
    services.on = ["overseerr"];
    reads = [];
    await after(31);
    expect(reads.every((r) => r.startsWith("overseerr"))).toBe(true);
    list = [];
    await after(1);
    const left = (await db.select().from(schema.backgroundState)).filter((r) => r.key.startsWith("requests:s:"));
    expect(left).toEqual([]);
  });

  it("drops what waits when the request is declined", async () => {
    add(2, 2, 2);
    await after(30);
    list[0].status = 3;
    list.push(show({ id: 5, by: 3, seasons: [1] }));
    await after(11);
    expect(titles()).toEqual(["Copper Hollow was declined"]);
  });
});

describe("followed series", () => {
  const HOLLOW = 70_002;
  const follow = (userId: string, tvdbId = HOLLOW) => db.insert(schema.seriesFollows).values({ userId, tvdbId, createdAt: new Date(now) });
  const follows = async () => (await db.select().from(schema.seriesFollows)).map((f) => f.userId).sort();
  const memos = async () => (await db.select().from(schema.backgroundState)).map((r) => r.key).filter((k) => k.startsWith("requests:s:"));
  /** Let what arrived settle and be told. */
  const settle = async () => {
    await after(31);
    await after(11);
  };

  beforeAll(async () => {
    await db.insert(schema.groups).values({ name: "t-readers" }).onConflictDoNothing();
    await db.insert(schema.sectionPermissions).values({ groupName: "t-readers", section: "library", level: "read" });
    const person = { createdAt: new Date(START), role: "user" };
    await db.insert(schema.users).values([
      { ...person, id: "cleo", name: "Cleo", email: "cleo@example.test", groups: ["t-readers"] },
      { ...person, id: "unseen", name: "Unseen", email: "unseen@example.test" },
    ]);
  });
  beforeEach(async () => {
    services.on = ["overseerr", "tautulli", "jellyfin", "sonarr"];
    at(START - DAY);
    add(2, 1, 1, 2);
    add(2, 2, 1);
    at(START);
    await started();
  });

  it("tells a follower of what arrives, without any request", async () => {
    await follow("cleo");
    await after(1);
    add(2, 2, 2, 3, 4);
    await settle();
    expect(sent()).toEqual([{ to: ["cleo"], kind: "follows", url: "/library/series/70002", title: "Copper Hollow, season 2: 3 new episodes", body: "Tap to watch." }]);
    await after(60);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("says nothing of specials or of what was there before the follow", async () => {
    await follow("cleo");
    add(2, 0, 1, 2);
    await after(1);
    await settle();
    expect(notify).not.toHaveBeenCalled();
  });

  it("counts for each follower only what arrived after they started", async () => {
    await follow("cleo");
    await after(1);
    add(2, 2, 2);
    await after(31);
    await follow("sofia");
    at(now + MIN);
    add(2, 2, 3);
    await settle();
    expect(sent().map((m) => [m.to, m.title])).toEqual([
      [["cleo"], "Copper Hollow, season 2: 2 new episodes"],
      [["sofia"], "Copper Hollow, season 2: 1 new episode"],
    ]);
  });

  it("sends two followers one message together", async () => {
    await follow("cleo");
    await follow("sofia");
    await after(1);
    add(2, 2, 2);
    await settle();
    expect(sent().map((m) => m.to)).toEqual([["cleo", "sofia"]]);
  });

  it("sends who asked and follows one message, for either kind", async () => {
    list = [show({ id: 4 })];
    await after(1);
    await follow("sofia");
    await follow("cleo");
    at(now + MIN);
    add(2, 2, 2);
    await settle();
    expect(sent().map((m) => [m.to, m.kind])).toEqual([
      [["sofia"], ["requests", "follows"]],
      [["cleo"], "follows"],
    ]);
  });

  it("doesn't flood when someone starts to follow a series that was watched already", async () => {
    list = [show({ id: 4 })];
    await after(1);
    add(2, 2, 2);
    await settle();
    at(now + DAY);
    add(2, 1, 3);
    at(now + DAY);
    notify.mockClear();
    await follow("cleo");
    await settle();
    expect(notify).not.toHaveBeenCalled();
  });

  it("says nothing twice after a restart", async () => {
    await follow("cleo");
    await after(1);
    add(2, 2, 2);
    await after(31);
    vi.stubEnv("DATABASE_URL", databaseUrl);
    vi.resetModules();
    const { requestsJob: restarted } = await import("@/lib/background/requests");
    await after(11, restarted);
    await after(24 * 60, restarted);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("finds a series that the media server gets later", async () => {
    noKeys.add(3);
    await follow("cleo", 70_003);
    library.set(3, new Map([[1, new Map()]]));
    await after(1);
    add(3, 1, 1);
    noKeys.clear();
    await settle();
    expect(titles()).toEqual(["The Paper Harbour, season 1: 1 new episode"]);
  });

  it("tries again after a failed read of the series", async () => {
    down.add("titles");
    await follow("cleo");
    await after(1);
    down.clear();
    add(2, 2, 2);
    await after(11);
    await settle();
    expect(titles()).toEqual(["Copper Hollow, season 2: 1 new episode"]);
  });

  it("looks a series up through a request's TMDB id when Sonarr doesn't answer, and again after a failure", async () => {
    list = [show({ id: 4, status: 1 })];
    await follow("cleo");
    down.add("sonarr");
    await after(1);
    down.add("titles");
    await after(6 * 60);
    down.clear();
    add(2, 2, 2);
    await settle();
    expect(titles().at(-1)).toBe("Copper Hollow, season 2: 1 new episode");
  });

  it("forgets the series once nobody follows it", async () => {
    await follow("cleo");
    await after(1);
    expect(await memos()).toEqual(["requests:s:2"]);
    await db.delete(schema.seriesFollows);
    await after(1);
    expect(await memos()).toEqual([]);
  });

  it("ends for who lost the library, seen twice, and not for who is unknown", async () => {
    await follow("milo");
    await follow("unseen");
    await follow("cleo");
    await after(1);
    expect(await follows()).toEqual(["cleo", "milo", "unseen"]);
    await after(1);
    expect(await follows()).toEqual(["cleo", "unseen"]);
  });

  it("leaves no count behind for who stopped following", async () => {
    const counts = async () => (await db.select().from(schema.backgroundState)).map((r) => r.key).filter((k) => /:(lost|gone):/.test(k));
    await follow("milo");
    await follow("cleo");
    await after(1);
    expect(await counts()).toEqual(["requests:lost:milo"]);
    await db.delete(schema.seriesFollows).where(eq(schema.seriesFollows.userId, "milo"));
    await after(1);
    expect(await counts()).toEqual([]);
    await follow("milo");
    await after(1);
    await db.delete(schema.seriesFollows);
    await after(1);
    expect(await counts()).toEqual([]);
  });

  it("takes the keys Overseerr gives now, also when one is gone", async () => {
    await follow("cleo");
    await after(1);
    noKeys.add(2);
    await after(6 * 60);
    const [row] = await db.select().from(schema.backgroundState).where(eq(schema.backgroundState.key, "requests:f:70002"));
    expect(row.value).not.toHaveProperty("plex");
  });

  it("ends when the series left the library, never for a failed or empty read", async () => {
    await follow("cleo");
    down.add("sonarr");
    await after(11);
    await after(11);
    down.clear();
    shelf = [];
    await after(11);
    await after(11);
    shelf = [1];
    await after(11);
    shelf = [1, 2];
    await after(11);
    shelf = [1];
    await after(11);
    expect(await follows()).toEqual(["cleo"]);
    // Not again before the next comparison is due.
    await after(1);
    expect(await follows()).toEqual(["cleo"]);
    await after(10);
    expect(await follows()).toEqual([]);
  });

  it("ends a follow without Overseerr too", async () => {
    services.on = ["sonarr"];
    await follow("cleo");
    shelf = [1];
    await after(11);
    await after(11);
    expect(await follows()).toEqual([]);
  });

  it("goes on when the follows can't be checked", async () => {
    await follow("cleo");
    const spy = vi.spyOn(db, "select").mockImplementationOnce(() => {
      throw new Error("locked");
    });
    await after(1);
    spy.mockRestore();
    expect(await follows()).toEqual(["cleo"]);
  });
});
