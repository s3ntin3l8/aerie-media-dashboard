// "Sonarr refuses its key": what sets and clears it, seen through getSnapshot() with a faked upstream.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ forwardAuth: null as string | null, host: 0, password: "right" }));

const config = (id: string) => ({
  id, name: id, cat: "automation", icon: "dns", logoSlug: null, embeddable: false,
  host: `${id}.test`, baseUrl: `http://${id}-${state.host}.test`, internalUrl: null, version: "1", note: null,
  sortOrder: 0, monitoringKey: null, insecureTls: false, active: true, keepAlive: false,
});
const IDS = ["sonarr", "overseerr", "qbittorrent"];
const secretOf = (id: string) => (id === "qbittorrent" ? `admin:${state.password}` : "key");

vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(async () => IDS.map(config)),
  getServiceSecret: vi.fn(async (id: string, kind?: string) => (kind === "forwardAuth" ? (id === "sonarr" ? state.forwardAuth : null) : secretOf(id))),
  getAllServiceSecrets: vi.fn(async (kind?: string) =>
    new Map(kind === "forwardAuth" ? (state.forwardAuth ? [["sonarr", state.forwardAuth]] : []) : IDS.map((id) => [id, secretOf(id)]))),
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: config(id).baseUrl, apiKey: secretOf(id), insecureTls: false })),
  isConfigured: vi.fn(async () => true),
  configMatchesLogo: vi.fn(() => false),
  getServiceConfigsByLogo: vi.fn(async () => []),
  getGroups: vi.fn(async () => []),
  getVisibility: vi.fn(async () => []),
  getMembers: vi.fn(async () => []),
  getDeploymentSetting: vi.fn(async () => null),
  updateServiceVersion: vi.fn(async () => {}),
}));
vi.mock("@/lib/db/bootstrap", () => ({ ensureDb: vi.fn(async () => {}) }));
vi.mock("@/lib/db/client", () => ({ schema: { accountLinks: {} }, db: { select: () => ({ from: async () => [] }) } }));

import { getSnapshot } from "@/lib/data/snapshot";
import { scrubForMember } from "@/lib/data/scrub";
import { ADMIN_LEVELS } from "@/lib/auth/sections";
import { clearKeyRefusals, forgetKeyRefusal } from "@/lib/integrations/keyRefusals";
import { clearTtlCache } from "@/lib/integrations/clients/cache";
import { qbittorrentItems } from "@/lib/integrations/clients/download";
import { serviceClient } from "@/lib/integrations/serviceClient";

/** What the faked upstream answers for a path of a service; anything it doesn't name works. */
let answer: (service: string, path: string) => number | "timeout" | Promise<number>;

beforeEach(() => {
  state.host++;
  state.forwardAuth = null;
  state.password = "right";
  clearKeyRefusals();
  clearTtlCache();
  answer = () => 200;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const { hostname, pathname } = new URL(url);
    const service = hostname.split("-")[0];
    if (pathname === "/api/v2/auth/login") {
      const status = await answer(service, pathname);
      if (status !== 200) return new Response("Forbidden", { status: status as number });
      const ok = String(init?.body).includes("password=right");
      return new Response(ok ? "Ok." : "Fails.", ok ? { headers: { "set-cookie": "SID=1; path=/" } } : {});
    }
    const status = await answer(service, pathname);
    if (status === "timeout") throw new Error("This operation was aborted");
    return Response.json(pathname.includes("torrents/info") ? [] : {}, { status });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function refused(): Promise<string[]> {
  return (await getSnapshot()).services.filter((s) => s.keyRefused).map((s) => s.id);
}

const only = (service: string, status: number | "timeout") => (s: string) => (s === service ? status : 200);

describe("a refused key in the snapshot", () => {
  it("is set by a 401 and cleared by the next poll that works, over several polls", async () => {
    expect(await refused()).toEqual([]);
    answer = only("sonarr", 401);
    expect(await refused()).toEqual(["sonarr"]);
    expect(await refused()).toEqual(["sonarr"]);
    answer = () => 200;
    expect(await refused()).toEqual([]);
  });

  it.each([403, 500, "timeout" as const])("isn't set by %s", async (status) => {
    answer = only("sonarr", status);
    expect(await refused()).toEqual([]);
  });

  it("isn't set behind forward-auth, where the 401 may come from the sign-in", async () => {
    state.forwardAuth = JSON.stringify({ method: "basic", username: "u", password: "p" });
    answer = only("sonarr", 401);
    expect(await refused()).toEqual([]);
  });

  it("is not cleared by an address that answers without a key", async () => {
    await refused(); // every address has accepted the key once
    clearTtlCache();
    answer = (s, path) => (s === "overseerr" && path !== "/api/v1/status" ? 401 : 200);
    expect(await refused()).toContain("overseerr");
  });

  it("is set although only the keyless address ever worked", async () => {
    answer = (s, path) => (s === "overseerr" && path !== "/api/v1/status" ? 401 : 200);
    expect(await refused()).toContain("overseerr");
  });

  it("stays quiet about one address that always answers 401 next to working ones", async () => {
    answer = (s, path) => (s === "sonarr" && path === "/api/v3/health" ? 401 : 200);
    for (let poll = 0; poll < 3; poll++) expect(await refused()).toEqual([]);
  });

  it("never reaches a member, also one with system write", async () => {
    answer = only("sonarr", 401);
    const snapshot = await getSnapshot();
    expect(snapshot.services.some((s) => s.keyRefused)).toBe(true);
    const seen = scrubForMember(snapshot, { id: "u1", role: "user", levels: ADMIN_LEVELS }, () => true);
    expect(JSON.stringify(seen)).not.toContain("keyRefused");
  });

  it("is forgotten when the service is saved, and an answer still under way doesn't bring it back", async () => {
    let release!: (status: number) => void;
    const client = await serviceClient("sonarr");
    answer = () => new Promise<number>((resolve) => (release = resolve));
    const late = client.json("/api/v3/queue").catch(() => {});
    await vi.waitFor(() => expect(release).toBeDefined());
    forgetKeyRefusal("sonarr");
    release(401);
    await late;
    answer = () => 403;
    expect(await refused()).toEqual([]);
  });
});

describe("the order of answers", () => {
  const call = async (path: string, status: number) => {
    answer = () => status;
    await (await serviceClient("sonarr")).json(path).catch(() => {});
  };
  const isRefused = async () => {
    answer = () => 403; // says nothing either way
    return (await refused()).includes("sonarr");
  };

  it.each([
    ["refusing first", [["/a", 401], ["/b", 200]]],
    ["working first", [["/b", 200], ["/a", 401]]],
  ] as const)("says nothing about an address that never accepted the key, %s", async (_name, calls) => {
    for (const [path, status] of calls) await call(path, status);
    expect(await isRefused()).toBe(false);
  });

  it("files ids under one address", async () => {
    await call("/api/v3/series/1", 200);
    await call("/api/v3/series/2", 401);
    expect(await isRefused()).toBe(true);
  });

  it("handles answers side by side", async () => {
    answer = () => 200;
    const client = await serviceClient("sonarr");
    await Promise.all([client.json("/a"), client.json("/b")]);
    answer = () => 401;
    await Promise.all([client.json("/a").catch(() => {}), client.json("/b").catch(() => {})]);
    expect(await isRefused()).toBe(true);
  });

  it("stops counting an address that keeps refusing while the others work", async () => {
    await call("/a", 200);
    await call("/b", 200);
    await call("/a", 401);
    await call("/b", 200);
    await call("/a", 401);
    expect(await isRefused()).toBe(false);
  });

  it("counts only calls to the service's own address", async () => {
    await call("http://elsewhere-0.test/a", 401);
    expect(await isRefused()).toBe(false);
  });

  it("reads a raw answer's status too", async () => {
    answer = () => 401;
    await (await serviceClient("sonarr")).raw("/a");
    expect(await isRefused()).toBe(true);
    answer = () => 200;
    await (await serviceClient("sonarr")).raw("/a");
    expect(await isRefused()).toBe(false);
  });
});

describe("qBittorrent's sign-in", () => {
  // No snapshot read needs qBittorrent; the Downloads page's does.
  const read = () => qbittorrentItems().catch(() => {});

  it("sets it for a wrong password, and saving signs in again", async () => {
    state.password = "wrong";
    await read();
    expect(await refused()).toEqual(["qbittorrent"]);
    forgetKeyRefusal("qbittorrent");
    await read();
    expect(await refused()).toEqual(["qbittorrent"]);
    forgetKeyRefusal("qbittorrent");
    state.password = "right";
    await read();
    expect(await refused()).toEqual([]);
  });

  it("sets it for a 401", async () => {
    answer = (s, path) => (path === "/api/v2/auth/login" ? 401 : 200);
    await read();
    expect(await refused()).toEqual(["qbittorrent"]);
  });

  it("doesn't count a temporary ban", async () => {
    answer = (s, path) => (path === "/api/v2/auth/login" ? 403 : 200);
    await read();
    expect(await refused()).toEqual([]);
  });
});
