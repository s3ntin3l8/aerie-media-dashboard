// Guards the demo's fake upstream (scripts/demo/upstream.mjs) against drifting from what Aerie's
// real clients parse: the REAL integration clients run against it over real HTTP, with only the
// credential lookup stubbed (so no DB is pulled in). If a client starts reading a field or
// endpoint the fake doesn't serve, the matching assertion here fails before the screenshots do.
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
// @ts-expect-error jsdom ships no types; it only parses the SVG here.
import { JSDOM } from "jsdom";
import { parse } from "yaml";
import { mockClientsRegistry, mockEnv } from "./clientsMocks";

const demo = vi.hoisted(() => ({ url: "", keys: {} as Record<string, string> }));

vi.mock("@/lib/integrations/registry", () => ({ ...mockClientsRegistry(), getServiceConfigs: vi.fn() }));
vi.mock("@/lib/env", () => mockEnv());

import { getServiceConfigs, getServiceCredentials, getServiceSecret, getDeploymentSetting } from "@/lib/integrations/registry";
import { clearDownloads, getDownloads } from "@/lib/media/downloads";
import { overseerrTitle } from "@/lib/integrations/clients/overseerr-title";
import { overseerrCreateIssue, overseerrIssue, overseerrIssueList, overseerrIssueTitle } from "@/lib/integrations/clients/overseerr-issues";
import {
  clearCache,
  clearTtlCache,
  tautulliActivity,
  tautulliUsers,
  tautulliPlays24h,
  tautulliStreamHistory,
  tautulliHomeStats,
  overseerrRequests,
  overseerrUsers,
  overseerrPermissions,
  overseerrSetPermissions,
  overseerrIssues,
  overseerrVersion,
  overseerrUserQuota, overseerrUpdateUserQuota,
  overseerrTrending,
  overseerrPopularMovies,
  overseerrPopularTv,
  overseerrWatchlist,
  overseerrUpcoming,
  overseerrRecommendations,
  overseerrGenres,
  overseerrByGenre,
  tautulliAddedSince,
  sonarrEpisodeCounts,
  arrDiskSpace,
  arrHealth,
  arrCalendar,
  arrHistory,
  gatusHealth,
  prometheusMetrics,
} from "@/lib/integrations/clients";
import { nzbgetItems, nzbgetSetPaused } from "@/lib/integrations/clients/download";
import { arrQueueAll } from "@/lib/integrations/clients/arrQueueFull";
import { fileSchema } from "@/lib/config/services";
import { startUpstream } from "../../scripts/demo/upstream.mjs";
import { aerieYaml, GATUS_NAMES, SERVICES } from "../../scripts/demo/config.mjs";
import { ACCOUNTS, ADMIN, CATALOG, FRIEND, PARTIAL, RECENTLY_ADDED, REQUESTS, SETTLE_TITLES, titleById, USERS } from "../../scripts/demo/catalog.mjs";
import { BACKDROPS, BACKDROP_TOP, COVERS } from "../../scripts/demo/artwork.mjs";
import { avatarForUser, avatarSvg, posterForRef, posterForTitle } from "../../scripts/demo/posters.mjs";

let now = Date.parse("2026-10-26T12:00:00Z");
let upstream: { url: string; close: () => Promise<void> };

beforeAll(async () => {
  upstream = await startUpstream({ port: 0, clock: () => now });
  demo.url = upstream.url;
  // Same keys config.mjs hands to Aerie; services without one are key-optional (or launch-only).
  demo.keys = Object.fromEntries(SERVICES.flatMap((s) => (s.apiKey ? [[s.id, s.apiKey]] : [])));
});
afterAll(async () => {
  await upstream.close();
});

afterEach(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  clearCache();
  vi.mocked(getServiceCredentials).mockImplementation((async (id: string) => ({
    baseUrl: `${demo.url}/${id}`,
    apiKey: demo.keys[id] ?? null,
    insecureTls: false,
  })) as never);
  vi.mocked(getServiceSecret).mockResolvedValue(null as never);
  vi.mocked(getDeploymentSetting).mockResolvedValue(null as never);
});

describe("catalogue", () => {
  it("only references titles and people it defines", () => {
    const ids = new Set(CATALOG.map((t: { tmdbId: number }) => t.tmdbId));
    for (const r of REQUESTS) expect(ids.has(r.tmdbId)).toBe(true);
    const people = new Set(ACCOUNTS.map((u: { id: number }) => u.id));
    for (const r of REQUESTS) expect(people.has(r.userId)).toBe(true);
    expect(SETTLE_TITLES).toHaveLength(3);
  });

  it("has a drawn cover and a backdrop for every title, and for nothing else", () => {
    const ids = CATALOG.map((t: { tmdbId: number }) => String(t.tmdbId)).sort();
    expect(Object.keys(COVERS).sort()).toEqual(ids);
    expect(Object.keys(BACKDROP_TOP).concat(Object.keys(BACKDROPS)).sort()).toEqual(ids);
  });

  it("draws posters and backdrops that parse as SVG, in their own shape, without text or network", () => {
    const svgDoc = (svg: string) => new JSDOM(svg, { contentType: "image/svg+xml" }).window.document;
    for (const t of CATALOG as { tmdbId: number }[]) {
      for (const [kind, width, height] of [["poster", "300", "450"], ["backdrop", "960", "540"]]) {
        const { contentType, body } = posterForTitle(t.tmdbId, kind);
        expect(contentType).toBe("image/svg+xml");
        const doc = svgDoc(body);
        expect(doc.documentElement.getAttribute("width")).toBe(width);
        expect(doc.documentElement.getAttribute("height")).toBe(height);
        expect(doc.querySelector("text, image, use")).toBeNull();
        // More than the background: the title's own shapes are in it.
        expect(doc.querySelectorAll("path, circle").length).toBeGreaterThan(1);
      }
    }
  });

  it("finds the cover for every kind of ref and falls back for unknown ones", () => {
    const own = posterForTitle(9102).body;
    for (const ref of ["/demo-9102.jpg", "/MediaCover/9102/poster.jpg", "/library/metadata/9102/thumb/1"]) {
      expect(posterForRef(ref).body).toBe(own);
    }
    expect(posterForRef("/nothing.jpg").body).toBe(posterForTitle(CATALOG[0].tmdbId).body);
    // An id outside the catalogue gets the plain grey card.
    expect(posterForTitle(9999).body).toContain("#546e7a");
    expect(posterForTitle(9999, "backdrop").body).toContain("#546e7a");
  });

  it("shows a person's initial, escaped, on their colour", () => {
    expect(avatarForUser(4).body).toContain(">C<");
    expect(avatarSvg({ name: "<b>", color: "#111111" })).toContain("&lt;");
  });
});

describe("tautulli", () => {
  beforeEach(() => {
    // The client windows its history/plays queries on the real Date.now(); pin it to the
    // upstream's clock or the fixture rows age out of those windows as the calendar moves on.
    // (Restored by the file-level afterEach.)
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
  });

  it("serves live sessions that advance with the clock", async () => {
    const a = await tautulliActivity();
    expect(a.sessions).toHaveLength(4);
    expect(a.totalKbps).toBeGreaterThan(0);
    expect(a.wanKbps).toBeGreaterThan(0);
    expect(a.sessions.some((s) => s.paused)).toBe(true);
    expect(a.sessions.some((s) => s.play === "transcode")).toBe(true);
    // The admin, two members away from home and the preview's friend, each under their own account.
    const [milo, ada] = [3, 2].map((id) => USERS.find((u: { id: number }) => u.id === id)!);
    expect(a.sessions.map((s) => [s.sourceUserId, s.title, s.device, s.local, s.play])).toEqual([
      [String(ADMIN.id), "Harbour Lights", "Living Room TV", true, "direct"],
      [String(milo.id), "Midnight Ledger", "iPad", false, "transcode"],
      [String(ada.id), "The Long Thaw", "Apple TV", false, "direct"],
      [String(FRIEND.id), "Lantern Street", "Chrome", true, "direct"],
    ]);
    const accounts = await tautulliUsers();
    for (const who of [ADMIN, FRIEND]) expect(accounts).toContainEqual(expect.objectContaining({ userId: String(who.id), email: who.email }));
    expect(a.sessions[0].art).toContain("/api/artwork?svc=tautulli");

    now += 10 * 60_000;
    const b = await tautulliActivity();
    expect(b.sessions[0].pos).toBeGreaterThan(a.sessions[0].pos);
    expect(b.sessions[3].pos).toBe(a.sessions[3].pos); // paused stays put
  });

  it("serves users, history and the leaderboard", async () => {
    expect((await tautulliUsers()).length).toBeGreaterThan(USERS.length);
    const plays = await tautulliPlays24h();
    expect(plays.hourly.reduce((x, y) => x + y, 0)).toBeGreaterThan(0);
    expect((await tautulliStreamHistory()).length).toBeGreaterThan(20);
    const top = await tautulliHomeStats();
    expect(top.users).toHaveLength(5);
    // Pictures are found by account, so every row has one.
    expect(top.users.every((u) => u.userId)).toBe(true);
    expect(top.popular.filter((p) => p.usersWatched >= 2)).toHaveLength(5);
    expect(top.popular.filter((p) => p.usersWatched === 1)).toHaveLength(1);
  });

  it("serves artwork for refs and avatars, and 404s unknown paths", async () => {
    const poster = await fetch(`${demo.url}/tautulli/api/v2?cmd=pms_image_proxy&img=${encodeURIComponent("/library/metadata/9101/thumb/1")}`);
    expect(poster.headers.get("content-type")).toBe("image/svg+xml");
    expect(await poster.text()).toBe(posterForTitle(9101).body);
    const avatar = await fetch(`${demo.url}/tautulli/api/v2?cmd=pms_image_proxy&img=${encodeURIComponent("/users/2/avatar")}`);
    expect(avatar.status).toBe(200);
    expect((await fetch(`${demo.url}/tautulli/api/v2?cmd=nope`)).status).toBe(404);
    expect((await fetch(`${demo.url}/unknown/anything`)).status).toBe(404);
  });
});

describe("overseerr", () => {
  it("names what goes with Harbour Lights and with the movie 9104, and nothing for another title", async () => {
    const names = async (kind: "movie" | "series", id: number) => (await overseerrRecommendations(kind, id)).map((t) => t.title);
    expect(await names("series", 9201)).toEqual(["The Paper Harbour", "The Long Thaw", "The Far Quay", "Fourth Ferry", "Copper Hollow", "Brightwater Station"]);
    expect(await names("movie", 9104)).toContain("Winter Signal");
    expect(await names("movie", 9101)).toEqual([]);
  });

  it("keeps a user's permissions as written, and refuses to change the owner", async () => {
    expect(await overseerrPermissions(3)).toBe(32 + 256);
    await overseerrSetPermissions(3, 32 + 512);
    expect(await overseerrPermissions(3)).toBe(32 + 512);
    await expect(overseerrSetPermissions(ADMIN.id, 32)).rejects.toThrow("403");
    expect(await overseerrPermissions(FRIEND.id)).toBe(32);
  });

  it("keeps a saved limit, where 0 is none", async () => {
    await overseerrUpdateUserQuota(4, { movieQuotaLimit: 2, movieQuotaDays: 30, tvQuotaLimit: null, tvQuotaDays: 7 });
    const quota = await overseerrUserQuota(4);
    expect([quota.movie.limit, quota.movie.days, quota.tv.limit]).toEqual([2, 30, null]);
  });

  it("resolves every request to a catalogue title once enrichment lands", async () => {
    let requests = await overseerrRequests();
    for (let i = 0; i < 50 && requests.some((r) => /^Request \d+$/.test(r.title)); i++) {
      await new Promise((r) => setTimeout(r, 50));
      clearTtlCache(); // keep the enrichment cache, refetch the list
      requests = await overseerrRequests();
    }
    expect(requests).toHaveLength(REQUESTS.length);
    const titles = requests.map((r) => r.title);
    for (const title of SETTLE_TITLES) expect(titles).toContain(title);
    expect(requests.every((r) => r.art?.startsWith("/api/artwork?svc=overseerr&ref=%2Fdemo-"))).toBe(true);
    expect(requests.every((r) => r.requesterName && r.requesterEmail)).toBe(true);
    expect(requests.map((r) => r.status)).toEqual(expect.arrayContaining(["pending", "available", "processing"]));
  });

  it("serves users, quota, issues, version and the discover feeds", async () => {
    const users = await overseerrUsers();
    expect(users.map((u) => u.email)).toContain("demo@aerie.invalid");
    // Noah has a limit, Ada none, and Jonas no account.
    const quota = await overseerrUserQuota(5);
    expect([quota.movie.limit, quota.tv.limit, quota.movie.days]).toEqual([5, 10, 7]);
    expect((await overseerrUserQuota(2)).movie.limit).toBeNull();
    expect(users.map((u) => u.email)).not.toContain("jonas@aerie.example");
    expect((await overseerrIssues()).open).toBe(2);
    expect(await overseerrVersion()).toBe("1.34.0");
    for (const feed of [overseerrTrending, overseerrPopularMovies, overseerrPopularTv, () => overseerrWatchlist(1)]) {
      const items = await feed();
      expect(items.length).toBeGreaterThan(0);
      expect(items[0].art).toContain("/api/artwork?svc=overseerr");
    }
    for (const kind of ["movie", "series"] as const) {
      const soon = (await overseerrUpcoming(kind)).results;
      expect(soon.length).toBeGreaterThan(0);
      expect(soon.every((i) => i.kind === kind && Date.parse(i.releaseDate!) > now)).toBe(true);
      const genres = await overseerrGenres(kind);
      expect(genres.length).toBeGreaterThanOrEqual(6);
      expect(genres[0].backdrop).toContain("/api/artwork?svc=overseerr");
      for (const { id, name } of genres) {
        const first = await overseerrByGenre(kind, id);
        const titles = [...first.results];
        for (let page = 2; page <= first.totalPages; page++) titles.push(...(await overseerrByGenre(kind, id, page)).results);
        expect(titles.length, name).toBeGreaterThan(0);
        expect(new Set(titles.map((i) => i.id)).size).toBe(titles.length);
        expect(titles.every((i) => i.kind === kind && titleById(i.id)!.genres.includes(name)), name).toBe(true);
        // One genre has more than a page, for "Show more".
        expect(first.totalPages, name).toBe(name === "Drama" ? 2 : 1);
      }
    }
  });
});

describe("asking for a title", () => {
  const api = (path: string, init?: RequestInit) => fetch(`${demo.url}/overseerr/api/v1/${path}`, init).then((r) => r.json());
  const post = (asUser: number, body: unknown) => api("request", { method: "POST", headers: { "X-API-User": String(asUser) }, body: JSON.stringify(body) });

  it("has a series of which some seasons are here or asked for", async () => {
    const t = await overseerrTitle(9208, "series");
    expect(t.seasons).toHaveLength(11);
    expect([...t.seasonStatus]).toEqual([[2, 5], [3, 2]]);
  });

  it("keeps a new request while it runs: the friend's waits for an OK and counts, and can be changed", async () => {
    const before = await api(`user/${FRIEND.id}/quota`);
    const made = await post(FRIEND.id, { mediaType: "tv", mediaId: 9208, seasons: [1, 4] });
    expect(made.status).toBe(1);
    expect((await api(`user/${FRIEND.id}/quota`)).tv.used).toBe(before.tv.used + 2);
    expect((await overseerrTitle(9208, "series")).requests).toEqual([{ id: made.id, seasons: [1, 4] }]);
    await api(`request/${made.id}`, { method: "PUT", body: JSON.stringify({ seasons: [4] }) });
    expect((await api(`request/${made.id}`)).seasons).toEqual([{ seasonNumber: 4 }]);
    expect((await api("request")).results).toHaveLength(REQUESTS.length + 1);
    await api(`request/${made.id}`, { method: "DELETE" });
    expect((await api("request")).results).toHaveLength(REQUESTS.length);
  });

  it("approves the admin's at once and reads a catalogue request", async () => {
    const made = await post(ADMIN.id, { mediaType: "movie", mediaId: 9103 });
    expect(made.status).toBe(2);
    expect((await overseerrTitle(9103, "movie")).requests).toEqual([{ id: made.id, seasons: [] }]);
    await api(`request/${made.id}`, { method: "DELETE" });
    expect(await api(`request/${REQUESTS[0].id}`)).toMatchObject({ id: REQUESTS[0].id, media: { tmdbId: REQUESTS[0].tmdbId } });
  });
});

describe("problem reports", () => {
  it("refuses a list parameter Overseerr doesn't know", async () => {
    expect((await fetch(`${demo.url}/overseerr/api/v1/issue?take=10&createdBy=${FRIEND.id}`)).status).toBe(400);
  });

  it("serves a title's media id and each person's own reports, and keeps a new one", async () => {
    const title = await overseerrIssueTitle(9201, "series");
    expect(title).toMatchObject({ title: "Harbour Lights", mediaId: 201, tvdbId: 79201 });
    expect(title?.seasons.find((s) => s.season === 2)?.episodes).toBeGreaterThanOrEqual(5);
    expect((await overseerrIssueList({ createdBy: FRIEND.id })).map((i) => i.tmdbId)).toEqual([9101]);
    const id = await overseerrCreateIssue({ userId: FRIEND.id, mediaId: 201, type: 2, message: "No sound", season: 2, episode: 5 });
    expect(await overseerrIssue(id)).toMatchObject({ tmdbId: 9201, authorId: FRIEND.id, season: 2, episode: 5, comments: [{ message: "No sound" }] });
    expect(await overseerrIssueList({ filter: "open", createdBy: FRIEND.id })).toHaveLength(2);
    await expect(overseerrIssue(999)).rejects.toThrow("404");
  });
});

describe("the start page's data", () => {
  it("has a month of additions, with episodes of one series to count", async () => {
    const items = await tautulliAddedSince(now - 30 * 86_400_000);
    expect(items).toHaveLength(RECENTLY_ADDED.length - 1);
    expect(items.filter((i) => i.title === "Saltwater Kin")).toHaveLength(2);
    expect(items.every((i) => i.added && i.art)).toBe(true);
  });

  it("gives each person their own watchlist, a partly available series and wide pictures", async () => {
    const mine = (await overseerrWatchlist(1)).map((i) => i.title);
    const theirs = (await overseerrWatchlist(2)).map((i) => i.title);
    expect(mine).not.toEqual(theirs);
    const trending = await overseerrTrending();
    expect(trending.find((i) => i.state === "partial")).toMatchObject({ kind: "series", arrId: PARTIAL.tmdbId });
    expect(trending[0].backdrop).toContain("kind=backdrop");
    expect(trending.filter((i) => !i.state).length).toBeGreaterThan(1);
    expect((await sonarrEpisodeCounts()).get(PARTIAL.tmdbId)).toEqual({ have: PARTIAL.have, total: PARTIAL.total });
  });
});

describe("sonarr and radarr", () => {
  it("serves a download queue that moves with the clock", async () => {
    const left = async () => (await arrQueueAll("sonarr")).map((r) => r.sizeleft!);
    const before = await left();
    now += 5_000;
    const after = await left();
    expect(after[0]).toBeLessThan(before[0]);
    // A finished download stays where it is.
    expect(after.filter((v) => v === 0)).toHaveLength(before.filter((v) => v === 0).length);
  });

  it("serves the complete queue with a season pack and the states a download can be in", async () => {
    vi.mocked(getServiceConfigs).mockResolvedValue(["sonarr", "radarr"].map((id) => ({ id, name: id, active: true })) as never);
    vi.mocked(getServiceSecret).mockImplementation(async (_id, kind) => (kind === "forwardAuth" ? null : "key"));
    clearTtlCache();
    clearDownloads();
    // The import count is against local midnight, so the app's day has to be the demo's.
    vi.useFakeTimers({ toFake: ["Date"], now });
    const { items, sources, importedToday } = await getDownloads().finally(() => vi.useRealTimers());
    expect(sources.every((s) => s.ok)).toBe(true);
    expect(items.every((i) => i.tmdbId && i.art?.startsWith("/api/artwork?"))).toBe(true);
    expect(items.find((i) => i.subtitle === "Season 2, 8 episodes")).toMatchObject({ queueIds: expect.any(Array), tvdbId: 79206 });
    expect(new Set(items.map((i) => i.state))).toEqual(new Set(["downloading", "attention", "queued", "paused"]));
    expect(items.find((i) => i.state === "attention")?.problem).toBeTruthy();
    expect(items.find((i) => i.tmdbId === 9104)).toMatchObject({ serviceId: "radarr", state: "downloading" });
    expect(importedToday).toBeGreaterThan(0);
  });

  it("serves disk space, health, calendar and history", async () => {
    for (const svc of ["sonarr", "radarr"] as const) {
      expect((await arrDiskSpace(svc)).length).toBe(3);
      const cal = await arrCalendar(svc);
      expect(cal.length).toBeGreaterThan(0);
      expect(cal[0].art).toContain(`/api/artwork?svc=${svc}`);
      expect(cal[0].deepPath).toBeTruthy();
      const hist = await arrHistory(svc);
      expect(new Set(hist.map((h) => h.event))).toEqual(new Set(["grabbed", "imported"]));
    }
    expect((await arrHealth("sonarr")).length).toBe(1);
    // The one its admin has dismissed (scripts/demo/dismissed.mjs).
    expect(await arrHealth("radarr")).toMatchObject([{ source: "UpdateCheck" }]);
  });
});

describe("nzbget", () => {
  it("serves status and queue over JSON-RPC", async () => {
    const { items, rate, held } = await nzbgetItems();
    expect(rate).toBeGreaterThan(0);
    expect(held).toBe(false);
    // Every download of the arr queue that NZBGet fetches, each with its `drone` value.
    expect(items).toHaveLength(9);
  });

  it("pauses and resumes a group, matched to the arr queue by `drone`", async () => {
    const { items } = await nzbgetItems();
    const downloadIds = new Set((await arrQueueAll("radarr")).map((r) => r.downloadId));
    const film = items.find((i) => i.drone && downloadIds.has(i.drone) && i.status === "DOWNLOADING")!;
    const status = async () => (await nzbgetItems()).items.find((i) => i.id === film.id)!.status;
    await nzbgetSetPaused(film.id, true);
    expect(await status()).toBe("PAUSED");
    await nzbgetSetPaused(film.id, false);
    expect(await status()).toBe("DOWNLOADING");
    await expect(nzbgetSetPaused(999, true)).rejects.toThrow("refused to pause");
    // One download of the demo can't be paused (the `message-failed` scene).
    const second = (await arrQueueAll("radarr")).find((r) => r.title?.startsWith("Second.Harvest"))!;
    const refused = items.find((i) => i.drone === second.downloadId)!;
    await expect(nzbgetSetPaused(refused.id, true)).rejects.toThrow("refused to pause");
    // Fourth Ferry starts paused, so there is something to resume.
    expect(items.some((i) => i.status === "PAUSED")).toBe(true);
  });

  it("gives the time left on the app's clock, however long this one has stood", async () => {
    const frozen = await startUpstream({ port: 0, clock: () => now, appClock: () => now + 3_600_000 });
    const res = await fetch(`${frozen.url}/radarr/api/v3/queue?includeMovie=true`);
    const { records } = (await res.json()) as { records: { estimatedCompletionTime?: string }[] };
    await frozen.close();
    const first = Date.parse(records[0].estimatedCompletionTime!);
    expect(first - now).toBeGreaterThan(3_600_000);
  });
});

describe("gatus", () => {
  it("reports every service, with one blip and qBittorrent down", async () => {
    const health = await gatusHealth();
    expect(health.map((h) => h.name).sort()).toEqual([...GATUS_NAMES].sort());
    expect(health.filter((h) => h.status !== "up").map((h) => h.name)).toEqual(["qBittorrent"]);
    expect(health.every((h) => h.beats.length === 30 && h.msHistory.length === 30)).toBe(true);
    const failing = health.filter((h) => h.beats.includes(0));
    expect(failing.map((h) => h.name).sort()).toEqual(["NZBGet", "qBittorrent"]);
    expect(failing.every((h) => h.uptime < 100 && h.lastIncidentAt)).toBe(true);
    const down = health.find((h) => h.name === "qBittorrent")!;
    expect(down.beats.slice(-6)).toEqual([1, 0, 0, 0, 0, 0]);
    expect(down.uptime24h).toBeCloseTo(98.26);
    expect(health.find((h) => h.name === "Plex")?.uptime24h).toBe(100);
  });
});

describe("prometheus", () => {
  it("serves a full node_exporter bundle", async () => {
    const m = await prometheusMetrics();
    expect(m.cpuPct).toBeGreaterThan(0);
    expect(m.cpuHistory).toHaveLength(40);
    expect(new Set(m.cpuHistory).size).toBeGreaterThan(10);
    expect(m.memTotalBytes).toBe(64 * 1024 ** 3);
    expect(m.memUsedBytes).toBeGreaterThan(0);
    expect(m.netInBps).toBeGreaterThan(0);
    expect(m.netOutBps).toBeGreaterThan(0);
    expect(m.diskUsedBytes).toBeGreaterThan(0);
    expect(m.diskTotalBytes).toBeGreaterThan(m.diskUsedBytes ?? 0);
    expect(m.load5).toBeGreaterThan(0);
    expect(m.load15).toBeGreaterThan(0);
    expect(m.uptimeSec).toBeGreaterThan(86_400);
    expect(m.swapTotalBytes).toBeGreaterThan(0);
    expect(m.filesystems.map((f) => f.mount)).toContain("/mnt/media");
  });
});

describe("aerieYaml", () => {
  it("parses against Aerie's config schema and only points at loopback", () => {
    const text = aerieYaml("http://127.0.0.1:3931/");
    const file = fileSchema.parse(parse(text));
    expect(file.services).toHaveLength(SERVICES.length);
    expect(new Set(file.services.map((s) => s.id)).size).toBe(file.services.length);
    for (const s of file.services) {
      expect(s.internalUrl).toBe(`http://127.0.0.1:3931/${s.id}`);
      // Only an embedded app has one: it makes the frame's scheme http.
      expect(s.baseUrl).toBe(s.embeddable ? `http://127.0.0.1:3931/stand-in/${s.id}` : undefined);
      if (!s.embeddable) expect(s.host).toMatch(/\.aerie\.example$/);
      else expect(s.host).toBe(`127.0.0.1:3931/stand-in/${s.id}`);
      expect(s.apiKey ?? "").not.toContain("${");
    }
    const embedded = file.services.filter((s) => s.embeddable);
    expect(embedded.map((s) => [s.id, s.keepAlive])).toEqual([["sonarr", true], ["radarr", false]]);
    expect(text).not.toMatch(/https?:\/\/(?!127\.0\.0\.1)/);
  });
});

describe("stand-in apps", () => {
  it("serves a page that says what it is, only for the embedded apps", async () => {
    const { startUpstream } = await import("../../scripts/demo/upstream.mjs");
    const upstream = await startUpstream({ port: 0 });
    try {
      const res = await fetch(`${upstream.url}/stand-in/sonarr/series/x`);
      expect(res.headers.get("content-type")).toContain("text/html");
      expect(await res.text()).toContain("This is not the real app");
      expect((await fetch(`${upstream.url}/stand-in/plex`)).status).toBe(404);
    } finally {
      await upstream.close();
    }
  });
});

describe("upstream error responses", () => {
  it("does not echo error details or stack traces to the client", async () => {
    const { startUpstream } = await import("../../scripts/demo/upstream.mjs");
    let calls = 0;
    const boom = await startUpstream({
      port: 0,
      // The first call is the server's own start time; every request after it blows up.
      clock: () => {
        if (calls++ > 0) throw new Error("secret-internal-detail at /srv/aerie/x.js:1:1");
        return Date.now();
      },
    });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const res = await fetch(`${boom.url}/tautulli/api/v2?cmd=get_activity`);
      const body = await res.text();
      expect(res.ok).toBe(false);
      expect(body).not.toMatch(/secret-internal-detail|\/srv\/|\.js:/);
    } finally {
      errors.mockRestore();
      await boom.close();
    }
  });
});

describe("tmdb stand-in", () => {
  it("serves poster art for the paths fetch-hook.mjs rewrites image.tmdb.org to", async () => {
    const { startUpstream } = await import("../../scripts/demo/upstream.mjs");
    const up = await startUpstream({ port: 0 });
    try {
      const res = await fetch(`${up.url}/tmdb/t/p/w342/demo-9101.jpg`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/svg+xml");
      expect(await res.text()).toContain("<svg");
    } finally {
      await up.close();
    }
  });
});

describe("a Sonarr that refuses its key", () => {
  it("answers its API with 401 while switched on, and nothing else", async () => {
    const upstream = await startUpstream({ control: { set: () => false } });
    const status = async (path: string, method = "GET") => (await fetch(`http://127.0.0.1:${upstream.port}${path}`, { method })).status;
    try {
      expect(await status("/__refuse/sonarr/on", "POST")).toBe(200);
      expect(await status("/sonarr/api/v3/queue")).toBe(401);
      expect(await status("/radarr/api/v3/queue")).toBe(200);
      expect(await status("/__refuse/sonarr/off", "POST")).toBe(200);
      expect(await status("/sonarr/api/v3/queue")).toBe(200);
    } finally {
      await upstream.close();
    }
  });
});
