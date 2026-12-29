import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

// What a non-admin can learn about a hidden service, through the real handlers and pages,
// the real visibility check and a real (in-memory) database.
const who = vi.hoisted(() => ({ role: "user", groups: ["friends"] as string[] }));

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { name: "Mia", email: "mia@x" } })) }));
vi.mock("@/lib/session", () => ({
  getSessionUser: vi.fn(async () => ({
    id: "mia@x", name: "Mia", email: "mia@x", role: who.role, groups: who.groups,
    levels: { requests: "write", approvals: "write", library: "write", downloads: "write", streams: "write", system: "write" },
  })),
}));
vi.mock("@/lib/data/snapshot", () => ({ getSnapshot: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));
vi.mock("@/components/views/Launcher", () => ({ ServiceViewById: () => null }));

import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { getSnapshot, type Snapshot } from "@/lib/data/snapshot";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { getFavorites, invalidateRegistryCache } from "@/lib/integrations/registry";
import { setFavoritesAction } from "@/app/(portal)/actions";
import { GET } from "@/app/api/snapshot/route";
import ServicePage from "@/app/(portal)/s/[service]/page";
import ServiceLayout from "@/app/(portal)/s/[service]/layout";
import { discoverForMember } from "@/lib/data/discover";
import { emptySnapshot } from "../snapshotFixture";

type Cat = "stream" | "request" | "automation" | "monitor" | "infra";
// Visible to friends: overseerr, audiobookshelf. Everything else is hidden.
const CONFIG: [id: string, cat: Cat][] = [
  ["overseerr", "request"], ["audiobookshelf", "stream"], ["plex", "stream"], ["jellyfin", "stream"],
  ["tautulli", "monitor"], ["sonarr", "automation"], ["radarr", "automation"], ["listenarr", "automation"],
  ["lazylibrarian", "automation"], ["bazarr", "automation"], ["qbittorrent", "automation"], ["nzbget", "automation"],
  ["beszel", "infra"],
];
const SHOWN = ["overseerr", "audiobookshelf"];
const HIDDEN = CONFIG.map(([id]) => id).filter((id) => !SHOWN.includes(id));
const hostOf = (id: string) => `${id}.hidden.test`;

beforeAll(async () => {
  await ensureDb();
  await db.insert(schema.services).values(
    CONFIG.map(([id, cat]) => ({ id, name: id[0].toUpperCase() + id.slice(1), cat, icon: "dns", host: hostOf(id) })),
  ).onConflictDoNothing();
  // Two stream services are switched off for friends; family may see one of them.
  await db.insert(schema.serviceVisibility).values([
    { serviceId: "plex", groupName: "friends", visible: false },
    { serviceId: "jellyfin", groupName: "friends", visible: false },
  ]).onConflictDoNothing();
  await db.insert(schema.deploymentSettings).values({ key: "fallbackGroup", value: "friends" }).onConflictDoNothing();
  invalidateRegistryCache();
});

const art = (svc: string, ref = "/x.jpg") => `/api/artwork?svc=${svc}&ref=${encodeURIComponent(ref)}`;
const item = (svc: string) => ({
  id: `${svc}-1`, title: "Big Film", art: art(svc), plexUrl: "https://app.plex.tv/1", jellyfinItemId: "j1",
  serviceUrl: `https://${hostOf("radarr")}/movie/1`,
});

function snapshot(): Snapshot {
  return emptySnapshot({
    services: CONFIG.map(([id, cat]) => ({
      id, cat, name: id[0].toUpperCase() + id.slice(1), host: hostOf(id), active: true, status: "up", beats: [], msHistory: [], version: "1",
      note: id === "overseerr" ? "Sends films on to Radarr" : "",
      centralLabel: id === "audiobookshelf" ? `Mirror of ${hostOf("plex")}` : undefined,
      route: {
        serviceId: id, router: "sonarr@docker", via: "traefik-sonarr", instance: "node", rule: `Host(\`${hostOf(id)}\`) || Host(\`${hostOf("sonarr")}\`)`,
        hosts: [hostOf(id), hostOf("sonarr")], middlewares: ["radarr-auth", "sso"], middlewareDetail: [{ name: "tautulli-auth", type: "forwardauth" }],
        status: "enabled", tls: true, forwardAuth: true, serverStatus: "up",
        cert: { notAfter: 1, daysRemaining: 9, domains: [hostOf("sonarr")], issuer: "ca", resolver: "le" },
      },
    })) as never,
    nowPlaying: ["plex", "jellyfin", "audiobookshelf"].map((src) => ({
      id: `${src}-s`, src, user: "Sam", title: "Film", art: art(src === "plex" ? "tautulli" : src), product: "Plex Web",
      backdrop: `${art("tautulli")}&kind=backdrop`, userAvatar: art("jellyfin"),
      ...(src === "audiobookshelf" ? { product: "Listening app" } : {}),
    })) as never,
    requests: [{ ...item("overseerr"), id: "os-1", user: "1", requesterAvatar: art("tautulli") }] as never,
    discover: { trending: [item("overseerr")] as never, popularMovies: [], popularTv: [], upcomingMovies: [] },
    library: [{ id: "listenarr-audiobooks", source: "listenarr", label: "Audiobooks", delta: "in Listenarr" }] as never,
    libraryAll: [{ id: "movies", source: "tautulli", label: "Movies", delta: "" }, { id: "ll-ebooks", source: "lazylibrarian", label: "eBooks", delta: "" }] as never,
    recent: [{ id: "ra-0", source: "tautulli", art: art("tautulli") }] as never,
    recentAll: [{ id: "jf-1", source: "jellyfin", art: art("jellyfin") }] as never,
    upcoming: [{ id: "sonarr-1", svc: "sonarr", deepPath: "/series/a", art: art("sonarr", "/sonarr/MediaCover/1/poster.jpg?lastWrite=2") }] as never,
    queue: ["sonarr", "radarr", "listenarr", "nzbget", "qbittorrent"].map((svc) => ({ id: `${svc}-1`, svc, title: "Film" })) as never,
    downloads: [{ id: "radarr-h1", svc: "radarr", title: "Film" }] as never,
    queueSource: "qbittorrent",
    arrQueueConfigured: true,
    nzbgetConfigured: true,
    nzbgetStatus: { paused: false } as never,
    qbittorrentConfigured: true,
    qbittorrent: { dlSpeed: 1 } as never,
    topStats: { users: [{ name: "Sam", plays: 1, avatar: art("tautulli") }], media: [{ title: "Film", plays: 1, art: art("tautulli") }] },
    metrics: { instance: hostOf("beszel") } as never,
    metricsBySource: { prometheus: null, beszel: { instance: hostOf("beszel") } as never },
    metricsSource: "beszel",
    beszelConfigured: true,
    storage: [{ path: "/data/radarr", label: "a" }, { path: "/data/media", label: "media" }] as never,
    arrHealth: [{ svc: "sonarr", message: "broken", wikiUrl: "https://wiki.servarr.com/sonarr" }] as never,
    bazarrWanted: { movies: 1 } as never,
    lazylibrarian: { books: 1 } as never,
    listenarr: { books: 1 } as never,
    portainerConfigured: true,
  });
}

beforeEach(() => {
  who.role = "user";
  who.groups = ["friends"];
  vi.mocked(getSnapshot).mockResolvedValue(snapshot());
});

/** Every string in the response. Keys are the Snapshot's own field names, the same for everyone. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];
}
const send = async (): Promise<Snapshot> => (await GET()).json();

describe("GET /api/snapshot with hidden services", () => {
  it("contains no hidden service's id, name or host anywhere", async () => {
    const data = await send();
    const all = strings(data).join("\n").toLowerCase();
    for (const id of HIDDEN) expect(all).not.toContain(id);
    expect(all).not.toContain("app.plex.tv");
    // A certificate's own field names are not values, but `jellyfinItemId` would name the server.
    expect(JSON.stringify(data)).not.toContain("jellyfinItemId");
    expect(data.services.map((s) => s.id)).toEqual(SHOWN);
    // The visible ones keep the host their frame needs.
    expect(data.services[0].host).toBe(hostOf("overseerr"));
    expect(data.visibility).toEqual([]);
    expect(data.groups).toEqual([]);
  });

  it("keeps the items, with neutral artwork links", async () => {
    const data = await send();
    expect(data.queue).toHaveLength(5);
    expect(data.recent).toHaveLength(1);
    expect(data.upcoming[0].art).toBe(`/api/artwork?svc=s5&ref=${encodeURIComponent("/MediaCover/1/poster.jpg?lastWrite=2")}`);
    expect(data.upcoming[0]).not.toHaveProperty("deepPath");
    expect(data.nowPlaying.map((p) => p.src)).toEqual(["s7", "s2", "audiobookshelf"]);
    expect(data.nowPlaying.map((p) => p.product)).toEqual([undefined, undefined, "Listening app"]);
    expect(data.queueSource).toBe("arr");
    expect([data.nzbgetStatus, data.qbittorrent, data.bazarrWanted, data.lazylibrarian, data.listenarr]).toEqual([null, null, null, null, null]);
    expect(data.storage.map((m) => m.path)).toEqual(["/data/media"]);
    expect(data.metrics).toEqual({ instance: null });
    expect(data.metricsSource).toBeNull(); // not "prometheus", which would be wrong
  });

  it("counts every group the person is in", async () => {
    await db.insert(schema.groups).values({ name: "family", label: "Family" }).onConflictDoNothing();
    who.groups = ["friends", "family"];
    // family has no rule, so its category default shows the two stream services.
    expect((await send()).services.map((s) => s.id)).toEqual(["overseerr", "audiobookshelf", "plex", "jellyfin"]);
  });

  it("treats someone in no listed group as the fallback group, and shows nothing without one", async () => {
    who.groups = ["strangers"];
    expect((await send()).services.map((s) => s.id)).toEqual(SHOWN);
    await db.delete(schema.deploymentSettings).where(eq(schema.deploymentSettings.key, "fallbackGroup"));
    expect((await send()).services).toEqual([]);
    who.groups = [];
    expect((await send()).services).toEqual([]);
    await db.insert(schema.deploymentSettings).values({ key: "fallbackGroup", value: "friends" });
  });

  it("sends an admin everything, unchanged", async () => {
    who.role = "admin";
    const { viewer: _viewer, ...data } = (await send()) as Snapshot & { viewer: unknown };
    expect(data).toEqual(JSON.parse(JSON.stringify(snapshot())));
  });
});

describe("getServiceAccess", () => {
  it("shows a non-admin nothing when the rules can't be read", async () => {
    const select = vi.spyOn(db, "select").mockImplementation(() => {
      throw new Error("db down");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const sees = await getServiceAccess({ role: "user", groups: ["friends"] });
    expect(sees({ id: "overseerr", cat: "request" })).toBe(false);
    expect((await getServiceAccess({ role: "admin", groups: [] }))({ id: "overseerr", cat: "request" })).toBe(true);
    select.mockRestore();
    warn.mockRestore();
  });
});

describe("/s/[service]", () => {
  const open = (service: string) => ServicePage({ params: Promise.resolve({ service }) });
  it("renders a visible service", async () => {
    expect((await open("overseerr")).props).toEqual({ serviceId: "overseerr" });
  });

  it("answers a hidden service like one that doesn't exist", async () => {
    await expect(open("sonarr")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("no-such-thing")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("refuses in the layout already, before the loading screen fixes the status at 200", async () => {
    const enter = (service: string) => ServiceLayout({ children: "page", params: Promise.resolve({ service }) });
    await expect(enter("sonarr")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(await enter("overseerr")).toBe("page");
  });

  it("opens any service for an admin", async () => {
    who.role = "admin";
    expect((await open("sonarr")).props.serviceId).toBe("sonarr");
  });
});

describe("pins", () => {
  it("keeps the stored pins on services the person can't see", async () => {
    await db.insert(schema.users).values({ id: "mia@x", name: "Mia", email: "mia@x", role: "user", createdAt: new Date() }).onConflictDoNothing();
    who.role = "admin";
    await setFavoritesAction(["sonarr", "overseerr"]);
    who.role = "user";
    await setFavoritesAction(["audiobookshelf"]);
    expect(await getFavorites("mia@x")).toEqual(["audiobookshelf", "sonarr"]);
  });
});

describe("discoverForMember", () => {
  it("cuts hidden links and names from search results", async () => {
    const [found] = await discoverForMember([item("overseerr") as never], { role: "user", groups: ["friends"] });
    expect(found).toEqual({ id: "overseerr-1", title: "Big Film", art: art("s4") });
  });
});
