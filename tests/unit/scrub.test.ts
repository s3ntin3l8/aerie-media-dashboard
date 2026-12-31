import { describe, it, expect } from "vitest";
import { scrubForMember } from "@/lib/data/scrub";
import { NO_LEVELS } from "@/lib/auth/sections";
import type { Snapshot } from "@/lib/data/snapshot";
import type { MediaRequest, NowPlaying, Service } from "@/lib/types";

/** Every service is visible; hiding has its own tests (scrub-visibility.test.ts). */
const all = () => true;

function makeService(overrides: Partial<Service> = {}): Service {
  return {
    id: "sonarr",
    name: "Sonarr",
    cat: "automation",
    icon: "television_classic",
    logoSlug: null,
    embeddable: false,
    central: false,
    centralLabel: null,
    host: "sonarr.example.com",
    scheme: "https",
    version: "4.0.0",
    note: "",
    active: true,
    keepAlive: false,
    status: "up",
    uptime: 99.9,
    ms: 50,
    beats: [],
    internalUrl: "http://sonarr:8989",
    insecureTls: false,
    monitoringKey: "sonarr",
    lokiQuery: '{container="sonarr"}',
    hasSecret: true,
    route: {
      router: "sonarr@docker",
      serviceId: "sonarr",
      instanceId: null,
      rule: "Host(`sonarr.example.com`)",
      hosts: ["sonarr.example.com"],
      middlewares: [],
      tls: true,
      cert: null,
    },
    authentik: { appSlug: "sonarr", everyone: true, groups: [], users: [], policyGated: false },
    forwardAuthConfig: { method: "bearer", username: "client", tokenUrl: "https://auth/token", clientId: "sonarr-id" },
    ...overrides,
  } as Service;
}

function makeSnapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    services: [makeService()],
    nowPlaying: [],
    activeStreams: 0,
    requests: [],
    requestsOk: true,
    users: [{ id: "u1", name: "Admin", email: "admin@x", role: "admin", groups: ["admins"] }],
    library: [],
    libraryAll: [],
    recent: [],
    recentAll: [],
    queue: [{ id: "q1", title: "Movie", svc: "nzbget", pct: 50, eta: "1h", speed: "5 MB/s" }],
    plays24h: [1, 2, 3],
    bandwidth: null,
    diskForecasts: [],
    storage: [{ mount: "/mnt/data", free: 100, total: 500 }],
    issues: null,
    arrHealth: [{ source: "sonarr", type: "warning", message: "test" }],
    upcoming: [],
    downloads: [{ source: "sonarr", title: "Ep", date: "2024-01-01" }],
    queueSource: "nzbget",
    arrQueueConfigured: true,
    nzbgetConfigured: true,
    nzbgetStatus: { downloadRate: 5000, remainingMB: 100, paused: false, standby: false, downloadedMB: 500, postJobs: 0, freeDiskMB: 9999, uptimeSec: 3600 },
    qbittorrentConfigured: true,
    qbittorrent: { dlSpeed: 1000, upSpeed: 200, downloaded: 0, uploaded: 0, downloading: 1, seeding: 2, torrents: 3, connectionStatus: "connected" },
    topStats: null,
    groups: [{ name: "admins", label: "Admins" }],
    visibility: [{ serviceId: "sonarr", groupName: "admins", visible: true }],
    adminGroup: "admins",
    metrics: null,
    metricsBySource: { prometheus: null, beszel: null },
    metricsSource: "prometheus",
    prometheusConfigured: true,
    beszelConfigured: false,
    beszelSystemId: null,
    discover: null,
    wizarr: null,
    prowlarr: null,
    agregarr: null,
    bazarrWanted: null,
    nzbhydra: null,
    lazylibrarian: null,
    listenarr: null,
    traefikConfigured: true,
    traefikDiscovered: [{ router: "test@docker", serviceId: "test", instanceId: null, rule: "Host(`test.example.com`)", middlewares: [], tls: false, cert: null }],
    traefikDismissed: ["old.host"],
    traefikInstances: [],
    authentikConfigured: true,
    lokiConfigured: true,
    ...overrides,
  } as Snapshot;
}

// A member of the default group: may read their own requests and the library.
const member = { id: "u2", role: "user" as const, levels: { ...NO_LEVELS, requests: "write" as const, library: "read" as const, system: "read" as const } };

const makeRequest = (over: Partial<MediaRequest>) => ({ title: "Dune", status: "pending", ...over }) as MediaRequest;
const makeStream = (id: string, user: string, portalUser: string) => ({ id, user, portalUser }) as NowPlaying;

describe("scrubForMember", () => {
  it.each([true, false])("keeps requestsOk=%s", (requestsOk) => {
    expect(scrubForMember(makeSnapshot({ requestsOk }), member, all).requestsOk).toBe(requestsOk);
  });

  it("strips admin-only top-level fields", () => {
    const s = makeSnapshot();
    const scrubbed = scrubForMember(s, member, all);
    expect(scrubbed.users).toEqual([]);
    expect(scrubbed.groups).toEqual([]);
    expect(scrubbed.visibility).toEqual([]);
    expect(scrubbed.adminGroup).toBe("");
    expect(scrubbed.traefikDiscovered).toEqual([]);
    expect(scrubbed.traefikDismissed).toEqual([]);
    expect(scrubbed.traefikInstances).toEqual([]);
    expect(scrubbed.traefikConfigured).toBe(false);
    expect(scrubbed.authentikConfigured).toBe(false);
    expect(scrubbed.arrHealth).toEqual([]);
    expect(scrubbed.downloads).toEqual([]);
    expect(scrubbed.queue).toEqual([]);
    expect(scrubbed.storage).toEqual([]);
    expect(scrubbed.arrQueueConfigured).toBe(false);
    expect(scrubbed.nzbgetConfigured).toBe(false);
    expect(scrubbed.nzbgetStatus).toBeNull();
    expect(scrubbed.qbittorrentConfigured).toBe(false);
    expect(scrubbed.qbittorrent).toBeNull();
    expect(scrubbed.prometheusConfigured).toBe(false);
    expect(scrubbed.beszelConfigured).toBe(false);
    expect(scrubbed.lokiConfigured).toBe(false);
    expect(scrubbed.beszelSystemId).toBeNull();
    expect(scrubbed.wizarr).toBeNull();
    expect(scrubbed.prowlarr).toBeNull();
    expect(scrubbed.agregarr).toBeNull();
    expect(scrubbed.nzbhydra).toBeNull();
  });

  it("strips admin-only per-service fields", () => {
    const s = makeSnapshot();
    const svc = scrubForMember(s, member, all).services[0];
    expect(svc.authentik).toBeUndefined();
    expect(svc.internalUrl).toBeUndefined();
    expect(svc.forwardAuthConfig).toBeUndefined();
    expect(svc.hasSecret).toBeUndefined();
    expect(svc.monitoringKey).toBeUndefined();
    expect(svc.lokiQuery).toBeUndefined();
    expect(svc.insecureTls).toBeUndefined();
  });

  it("preserves member-visible per-service fields", () => {
    const s = makeSnapshot();
    const svc = scrubForMember(s, member, all).services[0];
    expect(svc.id).toBe("sonarr");
    expect(svc.name).toBe("Sonarr");
    expect(svc.host).toBe("sonarr.example.com");
    expect(svc.status).toBe("up");
    // the figures need `system` write
    expect(svc.version).toBe("");
    expect(svc.route).toBeUndefined();
  });

  it("sends the health figures with `system` write", () => {
    const writer = { ...member, levels: { ...member.levels, system: "write" as const } };
    const svc = scrubForMember(makeSnapshot(), writer, all).services[0];
    expect(svc.version).toBe("4.0.0");
    expect(svc.uptime).toBe(99.9);
    expect(svc.route?.tls).toBe(true);
    expect(svc.internalUrl).toBeUndefined();
  });

  it("preserves member-visible snapshot fields", () => {
    const s = makeSnapshot();
    const scrubbed = scrubForMember(s, member, all);
    expect(scrubbed.services).toHaveLength(1);
    expect(scrubbed.nowPlaying).toEqual([]);
    expect(scrubbed.requests).toEqual([]);
    expect(scrubbed.library).toEqual([]);
    expect(scrubbed.recent).toEqual([]);
    expect(scrubbed.plays24h).toEqual([]);
    expect(scrubbed.metricsSource).toBe("prometheus");
    expect(scrubbed.metrics).toBeNull();
  });

  it("keeps discover", () => {
    const s = makeSnapshot({
      discover: { trending: [], popularMovies: [], popularTv: [], upcomingMovies: [] },
    });
    const scrubbed = scrubForMember(s, member, all);
    expect(scrubbed.discover).toBeDefined();
  });

  it("keeps the member's own request, without its email", () => {
    const s = makeSnapshot({ requests: [makeRequest({ id: "mine", portalUser: "u2", requesterEmail: "me@x" })] });
    const [mine] = scrubForMember(s, member, all).requests;
    expect(mine).toMatchObject({ id: "mine", portalUser: "u2" });
    expect(mine).not.toHaveProperty("requesterEmail");
    // the admin snapshot it was built from is left intact
    expect(s.requests[0].requesterEmail).toBe("me@x");
  });

  it("drops another person's request, an unattributed request and another person's stream", () => {
    const s = makeSnapshot({
      requests: [
        makeRequest({ id: "theirs", portalUser: "u3", requesterEmail: "them@x" }),
        makeRequest({ id: "nobody", requesterEmail: "ghost@x" }),
        makeRequest({ id: "mine", portalUser: "u2" }),
      ],
      nowPlaying: [makeStream("s1", "Somebody Else", "u3"), makeStream("s2", "Me", "u2")],
    });
    const scrubbed = scrubForMember(s, member, all);
    expect(scrubbed.requests.map((r) => r.id)).toEqual(["mine"]);
    expect(scrubbed.nowPlaying.map((np) => np.id)).toEqual(["s2"]);
  });

  it("counts only the person's own streams without `streams` read", () => {
    const s = makeSnapshot({ nowPlaying: [makeStream("s1", "Somebody Else", "u3"), makeStream("s2", "Me", "u2")], activeStreams: 2 });
    expect(scrubForMember(s, member, all).activeStreams).toBe(1);
    const watcher = { ...member, levels: { ...member.levels, streams: "read" as const } };
    expect(scrubForMember(s, watcher, all).activeStreams).toBe(2);
  });

  it("tells only people with `system` write how to stop a stream", () => {
    const stream = { ...makeStream("tt-1", "Me", "u2"), canStop: true, playbackId: "abc" };
    const s = makeSnapshot({ nowPlaying: [stream] });
    const [basic] = scrubForMember(s, member, all).nowPlaying;
    expect(basic).not.toHaveProperty("canStop");
    expect(basic).not.toHaveProperty("playbackId");
    const fixer = { ...member, levels: { ...member.levels, system: "write" as const } };
    expect(scrubForMember(s, fixer, all).nowPlaying[0]).toMatchObject({ canStop: true, playbackId: "abc" });
  });

  it("does not leak unrecognized future snapshot fields (allowlist not denylist)", () => {
    const s = { ...makeSnapshot(), futureSensitiveField: "secret-value" } as unknown as Snapshot;
    const scrubbed = scrubForMember(s, member, all);
    expect((scrubbed as unknown as Record<string, unknown>).futureSensitiveField).toBeUndefined();
  });

  it("does not leak unrecognized future service fields", () => {
    const svc = { ...makeService(), futureAdminField: "sensitive" } as unknown as Service;
    const s = makeSnapshot({ services: [svc] });
    const scrubbed = scrubForMember(s, member, all);
    expect((scrubbed.services[0] as unknown as Record<string, unknown>).futureAdminField).toBeUndefined();
  });
});

describe("scrubForMember: disk mounts", () => {
  const writer = { ...member, levels: { ...member.levels, system: "write" as const } };
  const noSonarr = (svc: { id: string }) => svc.id !== "sonarr";
  const disk = (mount: string) => ({ mount, usedBytes: 1, totalBytes: 2 });
  const host = (mounts: string[]) => ({ instance: "nas", cpuPct: 5, filesystems: mounts.map(disk) }) as NonNullable<Snapshot["metrics"]>;
  const withMounts = (...mounts: string[]) =>
    makeSnapshot({ metrics: host(mounts), metricsBySource: { prometheus: host(mounts), beszel: host(mounts) } });

  it("leaves out a mount that names a hidden service, though the metrics source is visible", () => {
    const scrubbed = scrubForMember(withMounts("/mnt/sonarr", "/mnt/data"), writer, noSonarr);
    for (const m of [scrubbed.metrics, scrubbed.metricsBySource.prometheus, scrubbed.metricsBySource.beszel]) {
      expect(m).toEqual(host(["/mnt/data"]));
    }
  });

  it("does so too when the metrics source is hidden, along with the instance", () => {
    const s = makeSnapshot({
      services: [makeService(), makeService({ id: "prometheus", name: "Prometheus", host: "prom.example.com" })],
      metrics: host(["/mnt/sonarr", "/mnt/data"]),
    });
    const scrubbed = scrubForMember(s, writer, () => false);
    expect(scrubbed.metrics).toEqual({ ...host(["/mnt/data"]), instance: null });
  });

  it("keeps a mount that names no service", () => {
    expect(scrubForMember(withMounts("/", "/mnt/data"), writer, noSonarr).metrics).toEqual(host(["/", "/mnt/data"]));
  });

  it("keeps every mount for a person who may see every service, and for admins", () => {
    const s = withMounts("/mnt/sonarr");
    expect(scrubForMember(s, writer, all).metrics).toEqual(host(["/mnt/sonarr"]));
    expect(scrubForMember(s, { ...writer, role: "admin" }, noSonarr)).toBe(s);
  });

  it("keeps metrics without disks as they are", () => {
    for (const metrics of [host([]), { instance: "nas", cpuPct: 5 } as NonNullable<Snapshot["metrics"]>]) {
      expect(scrubForMember(makeSnapshot({ metrics }), writer, noSonarr).metrics).toStrictEqual(metrics);
    }
  });

  it("keeps null metrics null", () => {
    const scrubbed = scrubForMember(makeSnapshot(), writer, noSonarr);
    expect(scrubbed.metrics).toBeNull();
    expect(scrubbed.metricsBySource).toEqual({ prometheus: null, beszel: null });
  });
});
