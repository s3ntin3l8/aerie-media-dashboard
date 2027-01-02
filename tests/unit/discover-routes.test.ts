import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// The start page's two routes: who may read them, and that a watchlist is only ever one's own.
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn(async () => () => true) }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/auth/overseerrAccount", () => ({ resolveOverseerrUserId: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({ getServiceSecret: vi.fn(), getServiceConfigs: vi.fn() }));
vi.mock("@/lib/integrations/clients", () => ({
  overseerrWatchlist: vi.fn(),
  tautulliAddedSince: vi.fn(),
  jellyfinAddedSince: vi.fn(),
  sonarrEpisodeCounts: vi.fn(),
}));

import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { resolveOverseerrUserId } from "@/lib/auth/overseerrAccount";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import * as C from "@/lib/integrations/clients";
import { GET as watchlistGET } from "@/app/api/discover/watchlist/route";
import { GET as newGET } from "@/app/api/discover/new/route";
import { withEpisodeCounts } from "@/lib/data/episodes";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";

const ask = () => new Request("http://aerie.example/api");

function as(id: string, levels: Partial<SectionLevels> = { requests: "write", library: "read" }, role: "admin" | "user" = "user") {
  vi.mocked(getSessionUser).mockResolvedValue({ id, name: id, email: `${id}@x`, role, groups: [], levels: role === "admin" ? ADMIN_LEVELS : { ...NO_LEVELS, ...levels } });
}

const added = (id: string, title: string) => ({ id, title, kind: "movie" as const, year: 2025, cat: "stream" as const, added: new Date().toISOString(), art: "/api/artwork?svc=tautulli&ref=%2Fx" });
const read = async (res: Response) => res.json();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(auth).mockResolvedValue({ user: { email: "mia@x" } } as never);
  vi.mocked(getServiceSecret).mockResolvedValue("secret");
  vi.mocked(getServiceConfigs).mockResolvedValue([{ id: "tautulli", active: true }, { id: "jellyfin", active: true }] as never);
  vi.mocked(resolveOverseerrUserId).mockImplementation(async (u) => ({ id: u.id === "mia" ? 4 : u.id === "sam" ? 5 : undefined, failed: false }));
  vi.mocked(C.overseerrWatchlist).mockImplementation(async (id) => [{ id: `w${id}`, title: `list of ${id}`, kind: "movie", serviceUrl: "http://radarr.lan/1" }] as never);
  vi.mocked(C.tautulliAddedSince).mockResolvedValue([added("1", "Plex film")]);
  vi.mocked(C.jellyfinAddedSince).mockResolvedValue([added("2", "Jellyfin film")]);
});
afterEach(() => vi.restoreAllMocks());

describe("GET /api/discover/watchlist", () => {
  it("gives two people their own watchlists", async () => {
    as("mia");
    const mia = await read(await watchlistGET(ask()));
    as("sam");
    const sam = await read(await watchlistGET(ask()));
    expect(mia).toEqual([{ id: "w4", title: "list of 4", kind: "movie" }]);
    expect(sam).toEqual([{ id: "w5", title: "list of 5", kind: "movie" }]);
    expect(vi.mocked(C.overseerrWatchlist).mock.calls.map((c) => c[0])).toEqual([4, 5]);
  });

  it("is empty without a linked account, when the lookup fails, and without Overseerr", async () => {
    as("nobody");
    expect(await read(await watchlistGET(ask()))).toEqual([]);
    as("admin", undefined, "admin");
    expect(await read(await watchlistGET(ask()))).toEqual([]);
    as("mia");
    vi.mocked(resolveOverseerrUserId).mockResolvedValueOnce({ id: 1, failed: true });
    expect(await read(await watchlistGET(ask()))).toEqual([]);
    vi.mocked(getServiceSecret).mockResolvedValueOnce(null);
    expect(await read(await watchlistGET(ask()))).toEqual([]);
    expect(C.overseerrWatchlist).not.toHaveBeenCalled();
    vi.mocked(C.overseerrWatchlist).mockRejectedValueOnce(new Error("down"));
    expect(await read(await watchlistGET(ask()))).toEqual([]);
  });

  it("needs a session and `requests` read", async () => {
    as("mia", { library: "write", approvals: "write" });
    expect((await watchlistGET(ask())).status).toBe(403);
    vi.mocked(auth).mockResolvedValueOnce(null as never);
    expect((await watchlistGET(ask())).status).toBe(401);
    expect(C.overseerrWatchlist).not.toHaveBeenCalled();
  });
});

describe("GET /api/discover/new", () => {
  it("needs a session and `library` read", async () => {
    as("mia", { requests: "write" });
    expect((await newGET(ask())).status).toBe(403);
    vi.mocked(auth).mockResolvedValueOnce(null as never);
    expect((await newGET(ask())).status).toBe(401);
    expect(C.tautulliAddedSince).not.toHaveBeenCalled();
  });

  it("sends a member entries that don't name the library server", async () => {
    as("mia");
    const items = await read(await newGET(ask()));
    expect(items).toMatchObject([{ id: "new-0", title: "Plex film", art: "/api/artwork?svc=s1&ref=%2Fx" }]);
    expect(C.jellyfinAddedSince).not.toHaveBeenCalled();
    as("boss", undefined, "admin");
    expect((await read(await newGET(ask())))[0].art).toContain("svc=tautulli");
  });

  it("falls back to Jellyfin, and is empty when neither answers", async () => {
    as("mia");
    vi.mocked(C.tautulliAddedSince).mockRejectedValue(new Error("down"));
    expect((await read(await newGET(ask())))[0].title).toBe("Jellyfin film");
    vi.mocked(getServiceConfigs).mockResolvedValue([{ id: "jellyfin", active: false }] as never);
    expect(await read(await newGET(ask()))).toEqual([]);
    vi.mocked(getServiceConfigs).mockRejectedValue(new Error("db"));
    expect(await read(await newGET(ask()))).toEqual([]);
  });
});

describe("withEpisodeCounts", () => {
  beforeEach(() => {
    vi.mocked(getServiceConfigs).mockResolvedValue([{ id: "sonarr", active: true }] as never);
  });

  it("does not ask a switched-off Sonarr", async () => {
    vi.mocked(getServiceConfigs).mockResolvedValue([{ id: "sonarr", active: false }] as never);
    expect(await withEpisodeCounts([{ partial: true, arrId: 1 }])).toEqual([{ partial: true, arrId: 1 }]);
    expect(C.sonarrEpisodeCounts).not.toHaveBeenCalled();
  });

  it("adds counts only where Sonarr knows a partial series", async () => {
    vi.mocked(C.sonarrEpisodeCounts).mockResolvedValue(new Map([[1, { have: 6, total: 10 }], [2, { have: 0, total: 10 }], [3, { have: 10, total: 10 }]]));
    const out = await withEpisodeCounts([{ partial: true, arrId: 1 }, { partial: true, arrId: 2 }, { partial: true, arrId: 3 }, { partial: true, arrId: 4 }, { arrId: 1 }]);
    expect(out.map((i) => i.episodes)).toEqual([{ have: 6, total: 10 }, undefined, undefined, undefined, undefined]);
  });

  it("reads nothing without a partial series, and invents nothing when Sonarr fails", async () => {
    await withEpisodeCounts([{ arrId: 1 }]);
    expect(C.sonarrEpisodeCounts).not.toHaveBeenCalled();
    vi.mocked(C.sonarrEpisodeCounts).mockRejectedValue(new Error("down"));
    expect(await withEpisodeCounts([{ partial: true, arrId: 1 }])).toEqual([{ partial: true, arrId: 1 }]);
  });
});
