// Which services a snapshot asks. Those whose figures no page shows are left alone.
import { beforeEach, describe, expect, it, vi } from "vitest";

const QUIET = ["wizarr", "prowlarr", "agregarr", "bazarr", "nzbhydra", "lazylibrarian", "nzbget", "qbittorrent"];
const IDS = [...QUIET, "sonarr", "radarr", "listenarr", "tautulli", "jellyfin", "overseerr", "prometheus", "beszel"];
const settings = vi.hoisted(() => ({ metricsSource: null as string | null }));

const config = (id: string) => ({
  id, name: id, cat: "automation", icon: "dns", logoSlug: null, embeddable: false,
  host: `${id}.test`, baseUrl: `http://${id}.test`, internalUrl: null, version: "1", note: null,
  sortOrder: 0, monitoringKey: null, insecureTls: false, active: true, keepAlive: false,
});

vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(async () => IDS.map(config)),
  getServiceSecret: vi.fn(async (_id: string, kind?: string) => (kind === "forwardAuth" ? null : "user:key")),
  getAllServiceSecrets: vi.fn(async (kind?: string) => new Map(kind === "forwardAuth" ? [] : IDS.map((id) => [id, "user:key"]))),
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `http://${id}.test`, apiKey: "user:key", insecureTls: false })),
  isConfigured: vi.fn(async () => true),
  configMatchesLogo: vi.fn(() => false),
  getServiceConfigsByLogo: vi.fn(async () => []),
  getGroups: vi.fn(async () => []),
  getVisibility: vi.fn(async () => []),
  getMembers: vi.fn(async () => []),
  getDeploymentSetting: vi.fn(async (key: string) => (key === "metricsSource" ? settings.metricsSource : null)),
  updateServiceVersion: vi.fn(async () => {}),
}));
vi.mock("@/lib/db/bootstrap", () => ({ ensureDb: vi.fn(async () => {}) }));
vi.mock("@/lib/db/client", () => ({ schema: { accountLinks: {} }, db: { select: () => ({ from: async () => [] }) } }));
// The hourly version check is its own thing (clients-version-key.test.ts).
vi.mock("@/lib/integrations/clients/version", () => ({ detectVersion: vi.fn(async () => null), probeVersion: vi.fn() }));

import { getSnapshot } from "@/lib/data/snapshot";
import { clearCache } from "@/lib/integrations/clients";

let urls: URL[];
beforeEach(() => {
  urls = [];
  settings.metricsSource = null;
  clearCache();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (url: string) => {
    urls.push(new URL(url));
    return Response.json({});
  });
});

const asked = () => new Set(urls.map((u) => u.hostname.replace(".test", "")));

describe("getSnapshot", () => {
  it("asks the services whose data a page shows, and no other", async () => {
    await getSnapshot();
    expect([...asked()].sort()).toEqual(["jellyfin", "listenarr", "overseerr", "prometheus", "radarr", "sonarr", "tautulli"]);
  });

  it("asks only the chosen metrics source", async () => {
    settings.metricsSource = "beszel";
    await getSnapshot();
    expect(asked()).toContain("beszel");
    expect(asked()).not.toContain("prometheus");
  });

  it("leaves out the reads only the old dashboard had", async () => {
    await getSnapshot();
    const reads = urls.map((u) => `${u.hostname.replace(".test", "")} ${u.searchParams.get("cmd") ?? u.pathname}`);
    for (const gone of ["tautulli get_libraries", "tautulli get_recently_added", "jellyfin /Items/Counts", "sonarr /api/v3/queue", "radarr /api/v3/queue", "sonarr /api/v3/history", "radarr /api/v3/history", "overseerr /api/v1/discover/movies/upcoming", "listenarr /api/v1/library"]) {
      expect(reads).not.toContain(gone);
    }
    expect(reads).toContain("sonarr /api/v3/calendar");
  });
});
