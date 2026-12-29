import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

const registry = vi.hoisted(() => ({
  getServiceConfigs: vi.fn(),
  getAllServiceSecrets: vi.fn(),
  getDeploymentSetting: vi.fn(),
  configMatchesLogo: (c: { id: string }, logo: string) => c.id === logo,
}));
vi.mock("@/lib/integrations/registry", () => registry);
const clients = vi.hoisted(() => ({ gatusHealth: vi.fn(), arrDiskSpace: vi.fn(), prometheusMetrics: vi.fn(), beszelMetrics: vi.fn() }));
vi.mock("@/lib/integrations/clients", () => clients);
vi.mock("@/lib/data/snapshot", () => ({ safe: (fn: () => Promise<unknown>) => fn().catch(() => null) }));
const access = vi.hoisted(() => ({ getServiceAccess: vi.fn() }));
vi.mock("@/lib/auth/serviceAccess", () => access);
const session = vi.hoisted(() => ({ auth: vi.fn(), getSessionUser: vi.fn() }));
vi.mock("@/auth", () => ({ auth: session.auth }));
vi.mock("@/lib/session", () => ({ getSessionUser: session.getSessionUser }));

import { getSimpleStatus, isBusy, statusFor } from "@/lib/data/simpleStatus";
import { GET } from "@/app/api/status/simple/route";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import { DEFAULT_SECTION_LEVELS } from "@/lib/db/defaults";

const config = (id: string, cat: string, over: Record<string, unknown> = {}) => ({
  id, name: id, cat, active: true, host: `${id}.internal.example`, monitoringKey: null, logoSlug: id, ...over,
});
const configs = [
  config("plex", "stream"),
  config("sonarr", "automation"),
  config("qbittorrent", "automation"),
  config("gatus", "monitor"),
  config("prometheus", "monitor"),
];
const health = (name: string, beats: number[], status = "up") => ({ key: name, name, beats, status });
const disk = (freeBytes: number) => [{ path: "/data", label: "Data", freeBytes, totalBytes: 100 }];

const admin = { role: "admin" as const, groups: [], levels: ADMIN_LEVELS };
const friend = { role: "user" as const, groups: ["friends"], levels: DEFAULT_SECTION_LEVELS.friends };

beforeEach(() => {
  vi.clearAllMocks();
  registry.getServiceConfigs.mockResolvedValue(configs);
  registry.getAllServiceSecrets.mockResolvedValue(new Map([["sonarr", "key"]]));
  registry.getDeploymentSetting.mockResolvedValue(null);
  access.getServiceAccess.mockImplementation(async (u: { role: string }) =>
    u.role === "admin" ? () => true : (s: { cat: string }) => s.cat !== "automation",
  );
  clients.gatusHealth.mockResolvedValue([health("plex", [1, 1]), health("sonarr", [1, 1]), health("qbittorrent", [0, 0], "down")]);
  clients.arrDiskSpace.mockResolvedValue(disk(50));
  clients.prometheusMetrics.mockResolvedValue({ cpuHistory: [10, 95, 95, 95, 95, 95] });
  session.auth.mockResolvedValue({ user: {} });
  session.getSessionUser.mockResolvedValue(friend);
});

describe("isBusy", () => {
  it("needs five minutes above 90%", () => {
    expect(isBusy([10, 91, 91, 91, 91, 91])).toBe(true);
    expect(isBusy([95, 95, 95, 95, 90])).toBe(false);
    expect(isBusy([95, 95])).toBe(false);
  });
  it("knows nothing from no history or a history of zeros", () => {
    expect(isBusy(undefined)).toBeNull();
    expect(isBusy([0, 0, 0, 0, 0])).toBeNull();
  });
});

describe("getSimpleStatus", () => {
  it("reads monitoring, disks and load, and counts problems for system write", async () => {
    const status = await getSimpleStatus(admin);
    expect(status.answers.map((a) => [a.key, a.word])).toEqual([["watching", "Working"], ["titles", "Delayed"], ["speed", "Busy"]]);
    expect(status.problems).toBe(2);
    expect(clients.arrDiskSpace).toHaveBeenCalledTimes(1);
  });

  it("gives a friend no count, no hidden names, hosts or figures", async () => {
    clients.arrDiskSpace.mockResolvedValue(disk(4));
    const status = await getSimpleStatus(friend);
    expect(status).not.toHaveProperty("problems");
    expect(status.answers.find((a) => a.key === "titles")?.text).toBe(
      "Part of the download system is down. The server is nearly out of space. Your requests are saved.",
    );
    expect(JSON.stringify(status)).not.toMatch(/qbittorrent|sonarr|internal\.example|\/data|95/i);
  });

  it("ignores an unknown service, whose beats are not proof", async () => {
    clients.gatusHealth.mockResolvedValue([health("plex", [1, 1], "unknown")]);
    expect((await getSimpleStatus(admin)).headline).toBe("Can't check right now");
  });

  it("can't check when monitoring fails, is inactive or nothing can be read", async () => {
    clients.gatusHealth.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.1"));
    const failed = await getSimpleStatus(admin);
    expect(failed.headline).toBe("Can't check right now");
    expect(JSON.stringify(failed)).not.toContain("ECONNREFUSED");
    registry.getServiceConfigs.mockResolvedValue(configs.map((c) => ({ ...c, active: c.id !== "gatus" })));
    clients.gatusHealth.mockClear();
    expect((await getSimpleStatus(admin)).headline).toBe("Can't check right now");
    expect(clients.gatusHealth).not.toHaveBeenCalled();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    registry.getServiceConfigs.mockRejectedValue(new Error("db gone"));
    expect((await getSimpleStatus(admin)).headline).toBe("Can't check right now");
  });

  it("matches a service by its monitoring key when it has one", async () => {
    registry.getServiceConfigs.mockResolvedValue([config("plex", "stream", { monitoringKey: "media_server" }), config("gatus", "monitor")]);
    clients.gatusHealth.mockResolvedValue([health("media_server", [0, 0], "down"), health("plex", [1, 1])]);
    expect((await getSimpleStatus(admin)).headline).toBe("Watching isn't working right now");
  });

  it("takes Beszel when chosen or alone, and leaves speed out without either", async () => {
    registry.getAllServiceSecrets.mockResolvedValue(new Map([["beszel", "a:b"]]));
    registry.getServiceConfigs.mockResolvedValue([...configs, config("beszel", "monitor")]);
    registry.getDeploymentSetting.mockResolvedValue("beszel");
    clients.beszelMetrics.mockResolvedValue({ cpuHistory: [5, 5, 5, 5, 5] });
    await getSimpleStatus(admin);
    expect(clients.beszelMetrics).toHaveBeenCalledTimes(1);
    expect(clients.prometheusMetrics).not.toHaveBeenCalled();
    registry.getDeploymentSetting.mockResolvedValue(null);
    registry.getServiceConfigs.mockResolvedValue([...configs.filter((c) => c.id !== "prometheus"), config("beszel", "monitor")]);
    await getSimpleStatus(admin);
    expect(clients.beszelMetrics).toHaveBeenCalledTimes(2);
    registry.getServiceConfigs.mockResolvedValue(configs.filter((c) => c.id !== "prometheus"));
    expect((await getSimpleStatus(admin)).answers.map((a) => a.key)).not.toContain("speed");
  });
});

describe("statusFor", () => {
  it("shows an admin the friend's view on request, and nobody else another one", async () => {
    const view = await statusFor({ ...admin, id: "a", name: "A", email: "a@x" }, true);
    expect(access.getServiceAccess).toHaveBeenLastCalledWith({ role: "user", groups: ["friends"] });
    expect(view).not.toHaveProperty("problems");
    expect(JSON.stringify(view)).not.toMatch(/qbittorrent/i);
    await statusFor({ ...friend, groups: ["guests"], id: "g", name: "G", email: "g@x" }, true);
    expect(access.getServiceAccess).toHaveBeenLastCalledWith({ role: "user", groups: ["guests"] });
  });
});

describe("GET /api/status/simple", () => {
  const get = (query = "") => GET(new Request(`http://localhost/api/status/simple${query}`));

  it("refuses the signed out and people without system read", async () => {
    session.auth.mockResolvedValueOnce(null);
    expect((await get()).status).toBe(401);
    session.getSessionUser.mockResolvedValue({ ...friend, levels: NO_LEVELS });
    const res = await get();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
    expect(clients.gatusHealth).not.toHaveBeenCalled();
  });

  it("answers with finished texts only, not cached", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(["answers", "checkedAt", "chip", "detail", "headline"]);
    expect(JSON.stringify(body)).not.toMatch(/qbittorrent|sonarr|internal\.example/i);
  });

  it("takes ?as=friend from an admin", async () => {
    session.getSessionUser.mockResolvedValue(admin);
    expect(await (await get()).json()).toHaveProperty("problems");
    expect(await (await get("?as=friend")).json()).not.toHaveProperty("problems");
  });
});
