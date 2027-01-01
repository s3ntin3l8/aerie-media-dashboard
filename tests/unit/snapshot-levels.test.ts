import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";

// What actually leaves the server, per level: through the real /api/snapshot handler
// and the real portal layout, with the real getSessionUser() and scrubForMember().
const state = vi.hoisted(() => ({ levels: {} as Record<string, string>, role: "user" }));

vi.mock("next/headers", () => ({ headers: vi.fn(async () => ({ get: () => null })) }));
vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { name: "Mia", email: "mia@x", role: state.role } })) }));
vi.mock("@/lib/auth/sectionLevels", () => ({ getSectionLevels: vi.fn(async () => state.levels) }));
vi.mock("@/lib/auth/permissions", () => ({ getSectionLevels: vi.fn(async () => state.levels) }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn(async () => () => true) }));
vi.mock("@/lib/integrations/registry", () => ({
  mirrorUser: vi.fn(async () => {}),
  getFavorites: vi.fn(async () => []),
  getDashboards: vi.fn(async () => null),
}));
vi.mock("@/lib/data/dismissals", () => ({ dismissalsFor: vi.fn(async () => undefined) }));
vi.mock("@/lib/env", () => ({ authConfigured: false }));
vi.mock("@/components/portal/PortalProvider", () => ({ PortalProvider: () => null }));
vi.mock("@/components/portal/DataProvider", () => ({ DataProvider: () => null }));
vi.mock("@/components/mobile/MobileShell", () => ({ MobileShell: () => null }));
vi.mock("@/components/mobile/MobileProvider", () => ({ MobileProvider: () => null }));
vi.mock("@/lib/data/snapshot", () => ({ getSnapshot: vi.fn(), getSnapshotFast: vi.fn() }));

import { GET } from "@/app/api/snapshot/route";
import PortalLayout from "@/app/(portal)/layout";
import { getSnapshot, getSnapshotFast, type Snapshot } from "@/lib/data/snapshot";
import { NO_LEVELS, type Level, type Section } from "@/lib/auth/sections";
import { emptySnapshot } from "../snapshotFixture";

const title = (id: string) => ({ id, title: `title-${id}`, serviceUrl: "http://radarr.lan/1" });
const service = {
  id: "sonarr", name: "Sonarr", host: "sonarr.test", status: "up", uptime: 99.9, uptime24h: 98, ms: 12,
  beats: [1, 1], msHistory: [12], lastIncidentAt: "2026-01-01", version: "4.0.1", canRestart: true,
  route: { router: "route-secret", hosts: ["sonarr.test"], middlewares: [] }, internalUrl: "http://10.9.9.9", containerName: "box-secret",
};
const stream = (id: string, user: string) => ({
  id, user, portalUser: id === "s2" ? "mia@x" : "sam@x", sourceUserId: `acct-${id}`, title: `title-${id}`, kind: "movie", src: "plex", device: "TV", play: "transcode", pos: 0.5, dur: 100,
  paused: false, res: "4K", bitrate: "20.0", codec: "HEVC", ipPublic: "203.0.113.7", geo: { city: "Townsville" },
  platform: "Android", productVersion: "9.9", sessionKbps: 20000, location: "wan", local: false,
});
const full = emptySnapshot({
  services: [service] as never,
  nowPlaying: [stream("s1", "Sam Other"), { ...stream("s2", "mia@x"), ipPublic: "198.51.100.1", geo: { city: "Homeville" } }] as never,
  activeStreams: 2,
  requests: [
    { id: "mine", user: "1", portalUser: "mia@x", requesterName: "Mia", requesterEmail: "mia@x" },
    { id: "theirs", user: "2", portalUser: "sam@x", requesterName: "Sam Other", requesterEmail: "sam@x", serviceUrl: "http://radarr.lan/2" },
    { id: "nobody", user: "3", requesterName: "ghost@x", requesterEmail: "ghost@x" },
  ] as never,
  issues: { open: 1, items: [] },
  library: [{ id: "movies", label: "Movies" }, { id: "plays", label: "Plays 24h" }] as never,
  libraryAll: [{ id: "movies", label: "Movies" }, { id: "plays", label: "Plays 24h" }] as never,
  recent: [{ id: "recent" }] as never,
  recentAll: [{ id: "recent" }] as never,
  upcoming: [{ id: "up" }] as never,
  bazarrWanted: { movies: 1 } as never,
  lazylibrarian: { books: 1 } as never,
  listenarr: { books: 1 } as never,
  queue: [{ id: "q" }] as never,
  downloads: [{ id: "d" }] as never,
  queueSource: "qbittorrent",
  arrQueueConfigured: true,
  nzbgetConfigured: true,
  nzbgetStatus: { paused: false } as never,
  qbittorrentConfigured: true,
  qbittorrent: { dlSpeed: 1 } as never,
  plays24h: [1, 2],
  bandwidth: { totalMbps: 20, wanMbps: 20 },
  topStats: { users: [{ name: "Sam Other", plays: 1 }], media: [] },
  metrics: { instance: "node-secret" } as never,
  metricsBySource: { prometheus: { instance: "node-secret" } as never, beszel: null },
  metricsSource: "beszel",
  prometheusConfigured: true,
  beszelConfigured: true,
  storage: [{ path: "/mnt/secret" }] as never,
  diskForecasts: [{ name: "/mnt/secret", text: "Full in about 3 weeks at the current pace" }],
  arrHealth: [{ svc: "sonarr", message: "health-secret" }] as never,
  portainerConfigured: true,
  discover: {
    trending: [title("t")] as never, popularMovies: [], popularTv: [], upcomingMovies: [],
  },
  users: [{ id: "u", name: "Sam Other", email: "sam@x" }] as never,
});

async function fromRoute(): Promise<Snapshot> {
  return (await GET()).json();
}
async function fromLayout(): Promise<Snapshot> {
  const tree = (await PortalLayout({ children: React.createElement("div") })) as React.ReactElement<{
    children: React.ReactElement<{ children: React.ReactElement<{ initial: Snapshot }> }>;
  }>;
  // What React serializes into the page.
  return JSON.parse(JSON.stringify(tree.props.children.props.children.props.initial));
}

beforeEach(() => {
  state.role = "user";
  state.levels = { ...NO_LEVELS };
  vi.mocked(getSnapshot).mockResolvedValue(full);
  vi.mocked(getSnapshotFast).mockResolvedValue({ snapshot: full, stale: false });
});

/** Names, addresses and IPs of other people, and admin-only details. */
const OTHERS = /Sam Other|sam@x|ghost@x|203\.0\.113\.7|Townsville|radarr\.lan|10\.9\.9\.9|box-secret/;

type Row = [string, Section, Level, (s: Snapshot) => unknown, (s: Snapshot) => unknown];
/** name, section, level needed, what arrives with it, what arrives without it */
const ROWS: Row[] = [
  ["own requests", "requests", "read", (s) => expect(s.requests.map((r) => r.id)).toEqual(["mine"]), (s) => expect(s.requests).toEqual([])],
  ["other people's requests, counts and issues", "approvals", "read",
    (s) => { expect(s.requests.map((r) => r.id)).toEqual(["mine", "theirs", "nobody"]); expect(s.issues).not.toBeNull(); },
    (s) => { expect(s.requests).toEqual([]); expect(s.issues).toBeNull(); }],
  ["library, recent and upcoming", "library", "read",
    (s) => { for (const list of [s.library, s.libraryAll, s.recent, s.recentAll, s.upcoming]) expect(list).toHaveLength(1); expect(s.bazarrWanted && s.lazylibrarian && s.listenarr).toBeTruthy(); },
    (s) => { for (const list of [s.library, s.libraryAll, s.recent, s.recentAll, s.upcoming]) expect(list).toEqual([]); expect([s.bazarrWanted, s.lazylibrarian, s.listenarr]).toEqual([null, null, null]); }],
  ["queue and downloads", "downloads", "read",
    (s) => { expect(s.queue).toHaveLength(1); expect(s.downloads).toHaveLength(1); expect(s.qbittorrent && s.nzbgetStatus).toBeTruthy(); expect(s.queueSource).toBe("qbittorrent"); },
    (s) => { expect([s.queue, s.downloads]).toEqual([[], []]); expect([s.qbittorrent, s.nzbgetStatus]).toEqual([null, null]); expect([s.arrQueueConfigured, s.nzbgetConfigured, s.qbittorrentConfigured]).toEqual([false, false, false]); }],
  ["other people's streams, bandwidth and top stats", "streams", "read",
    (s) => { expect(s.nowPlaying.map((p) => p.id)).toEqual(["s1", "s2"]); expect(s.activeStreams).toBe(2); expect(s.bandwidth && s.topStats).toBeTruthy(); expect(s.plays24h).toEqual([1, 2]); },
    (s) => { expect(s.nowPlaying.map((p) => p.id)).toEqual(["s2"]); expect(s.activeStreams).toBe(1); expect([s.bandwidth, s.topStats]).toEqual([null, null]); expect(s.plays24h).toEqual([]); }],
  ["metrics, storage, warnings and service figures", "system", "write",
    (s) => { expect(s.metrics && s.metricsBySource.prometheus).toBeTruthy(); expect(s.storage).toHaveLength(1); expect(s.diskForecasts).toHaveLength(1); expect(s.arrHealth).toHaveLength(1); expect(s.services[0]).toMatchObject({ uptime: 99.9, uptime24h: 98, ms: 12, beats: [1, 1], version: "4.0.1", canRestart: true }); expect(s.services[0].route).toBeDefined(); expect(s.portainerConfigured).toBe(false); },
    (s) => { expect(s.metrics).toBeNull(); expect(s.metricsBySource).toEqual({ prometheus: null, beszel: null }); expect(s.metricsSource).toBe("prometheus"); expect([s.storage, s.arrHealth, s.diskForecasts]).toEqual([[], [], []]); expect(s.services[0]).toMatchObject({ uptime: 0, ms: 0, version: "", host: "sonarr.test" }); expect(s.services[0].beats.every((b) => b === -1)).toBe(true); for (const k of ["uptime24h", "lastIncidentAt", "route", "canRestart"] as const) expect(s.services[0][k]).toBeUndefined(); expect([s.prometheusConfigured, s.beszelConfigured, s.portainerConfigured]).toEqual([false, false, false]); }],
  ["service up/down", "system", "read", (s) => expect(s.services[0].status).toBe("up"), (s) => expect(s.services[0].status).toBe("unknown")],
];

describe.each([["GET /api/snapshot", fromRoute], ["the portal layout", fromLayout]])("%s", (_name, send) => {
  it.each(ROWS)("sends %s only with %s %s", async (_row, section, level, withIt, without) => {
    state.levels = { ...NO_LEVELS, [section]: level };
    const granted = await send();
    withIt(granted);
    // Without streams/approvals nobody else's name, address or IP is in the JSON.
    if (section !== "streams" && section !== "approvals") expect(JSON.stringify(granted)).not.toMatch(OTHERS);
    state.levels = { ...NO_LEVELS };
    const denied = await send();
    without(denied);
    expect(JSON.stringify(denied)).not.toMatch(OTHERS);
  });

  it("never sends a requester's e-mail address to a non-admin, at any level", async () => {
    state.levels = { requests: "write", approvals: "write", library: "write", downloads: "write", streams: "write", system: "write" };
    const json = JSON.stringify(await send());
    expect(json).not.toMatch(/sam@x|ghost@x|radarr\.lan/);
    expect(json).not.toContain("requesterEmail");
  });

  it("sends one's own requests with everyone's to an `approvals` reader", async () => {
    state.levels = { ...NO_LEVELS, approvals: "read" };
    expect((await send()).requests.map((r) => r.id)).toEqual(["mine", "theirs", "nobody"]);
  });

  it("cuts a stream down to the allowlist without `system` write, the person's own too", async () => {
    state.levels = { ...NO_LEVELS, streams: "read", system: "read" };
    const [theirs, own] = (await send()).nowPlaying;
    for (const s of [theirs, own]) {
      expect(s).toMatchObject({ device: "TV", play: "transcode", location: "wan", local: false, res: "—", bitrate: "0", codec: "—", pos: 0.5 });
      expect(JSON.stringify(s)).not.toMatch(/203\.0|198\.51|Townsville|Homeville|Android|9\.9|HEVC|20\.0|sessionKbps/);
    }
  });

  it("leaves the admin's data as it was", async () => {
    state.role = "admin";
    const { viewer: _viewer, ...data } = (await send()) as Snapshot & { viewer: unknown };
    expect(data).toEqual(JSON.parse(JSON.stringify(full)));
  });
});
