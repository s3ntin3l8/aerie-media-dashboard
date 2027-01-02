import { describe, it, expect, vi, beforeEach } from "vitest";
import { levelsFor } from "../levels";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/media/downloads", () => ({ getDownloads: vi.fn() }));
vi.mock("@/lib/background/slowdown", () => ({ downloadsSlowed: vi.fn(async () => false) }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({ getServiceConfigs: vi.fn() }));

import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { getDownloads } from "@/lib/media/downloads";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { downloadsSlowed } from "@/lib/background/slowdown";
import { GET } from "@/app/api/downloads/route";
import type { Downloads } from "@/lib/media/downloadTypes";

const ask = () => new Request("http://aerie.example/api");

const item = (serviceId: "sonarr" | "radarr", over = {}) => ({
  key: `${serviceId}:abc`,
  serviceId,
  queueIds: [1],
  downloadId: "abc",
  title: "T",
  release: "T.2025",
  art: `/api/artwork?svc=${serviceId}&ref=${encodeURIComponent(`/${serviceId}/MediaCover/1/poster.jpg`)}`,
  clientName: "qBittorrent",
  indexer: "Idx (Prowlarr)",
  pct: 1,
  sizeBytes: 1,
  leftBytes: 1,
  state: "attention" as const,
  problem: "qBittorrent is unavailable",
  ...over,
});

const downloads: Downloads = {
  items: [item("sonarr"), item("radarr", { clientName: "NZBGet", indexer: "Idx", problem: "No space left" })],
  sources: [
    { id: "sonarr", name: "Sonarr", ok: false, error: "could not be reached" },
    { id: "radarr", name: "Radarr", ok: true },
  ],
  importedToday: 3,
};

const service = (id: string, name: string) => ({ id, name, cat: "automation", host: `${id}.example` });

const signIn = (role: "admin" | "user", levels = levelsFor(role)) => {
  vi.mocked(auth).mockResolvedValue({ user: { id: "u1" } } as never);
  vi.mocked(getSessionUser).mockResolvedValue({ id: "u1", role, groups: [], levels } as never);
};
const mayRead = { ...levelsFor("user"), downloads: "read" as const };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getDownloads).mockResolvedValue(downloads);
  vi.mocked(getServiceConfigs).mockResolvedValue([
    service("sonarr", "Sonarr"),
    service("radarr", "Radarr"),
    service("qbittorrent", "qBittorrent"),
    service("prowlarr", "Prowlarr"),
    service("nzbget", "NZBGet"),
  ] as never);
});

describe("GET /api/downloads", () => {
  it("answers 401 without a session and reads nothing", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    const res = await GET(ask());
    expect(res.status).toBe(401);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(getDownloads).not.toHaveBeenCalled();
  });

  it("answers 403 without `downloads` read and reads nothing", async () => {
    signIn("user");
    const res = await GET(ask());
    expect(res.status).toBe(403);
    expect(getDownloads).not.toHaveBeenCalled();
  });

  it("gives an admin the queue as it is", async () => {
    signIn("admin");
    const res = await GET(ask());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual(downloads);
  });

  it("says that Aerie has slowed the downloads, to everyone who reads them", async () => {
    signIn("user", mayRead);
    vi.mocked(getServiceAccess).mockResolvedValue(() => false);
    vi.mocked(downloadsSlowed).mockResolvedValueOnce(true);
    expect((await (await GET(ask())).json()).slowed).toBe(true);
  });

  it("names no hidden service to someone else", async () => {
    signIn("user", mayRead);
    vi.mocked(getServiceAccess).mockResolvedValue((s) => ["radarr", "nzbget"].includes(s.id));
    const res = await GET(ask());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.items[0]).toMatchObject({ key: "s5:q1", serviceId: "s5", problem: "Needs a look by an admin" });
    expect(body.items[0].clientName).toBeUndefined();
    expect(body.items[0].indexer).toBeUndefined();
    expect(body.items[0].art).toBe(`/api/artwork?svc=s5&ref=${encodeURIComponent("/MediaCover/1/poster.jpg")}`);
    expect(body.items[1]).toMatchObject({ key: "radarr:q1", serviceId: "radarr", clientName: "NZBGet", indexer: "Idx", problem: "No space left" });
    expect(body.sources).toEqual([
      { id: "s5", name: "Series", ok: false, error: "could not be reached" },
      { id: "radarr", name: "Radarr", ok: true },
    ]);
    expect(JSON.stringify(body)).not.toMatch(/sonarr|qbittorrent|prowlarr|abc/i); // nor the download id
  });
});
