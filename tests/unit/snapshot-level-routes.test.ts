import { describe, it, expect, vi, beforeEach } from "vitest";

// The level checks of /api/history, /api/discover and the read action.
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn(async () => () => true) }));
vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { email: "mia@x" } })) }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/db/client", () => ({ db: {}, schema: {} }));
vi.mock("@/lib/db/bootstrap", () => ({ ensureDb: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceSecret: vi.fn(async () => "secret"),
  getServiceConfigs: vi.fn(async () => []),
  getMembers: vi.fn(async () => []),
}));
vi.mock("@/lib/integrations/clients", () => ({
  tautulliStreamHistory: vi.fn(),
  tautulliUsers: vi.fn(async () => []),
  overseerrSearch: vi.fn(),
  overseerrMediaByTmdb: vi.fn(),
}));

import { getSessionUser } from "@/lib/session";
import { tautulliStreamHistory, overseerrSearch, overseerrMediaByTmdb } from "@/lib/integrations/clients";
import { GET as historyGET } from "@/app/api/history/route";
import { GET as discoverGET } from "@/app/api/discover/route";
import { resolveDiscoverItem } from "@/app/(portal)/requests/actions";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";

function as(levels: Partial<SectionLevels>, role: "admin" | "user" = "user") {
  vi.mocked(getSessionUser).mockResolvedValue({
    id: "mia@x", name: "Mia", email: "mia@x", role, groups: [], levels: role === "admin" ? ADMIN_LEVELS : { ...NO_LEVELS, ...levels },
  });
}

const entry = (user: string) => ({ id: 1, title: "t", kind: "movie", user, started: 1, duration: 2, watchedStatus: 1, ipAddress: "203.0.113.7", player: "Sam's iPad", platform: "iOS", bitrate: 8000, userId: 42 });
const item = { id: "603", title: "Dune", serviceUrl: "http://radarr.lan/1" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(tautulliStreamHistory).mockResolvedValue([entry("Sam Other"), entry("Mia")] as never);
  vi.mocked(overseerrSearch).mockResolvedValue([item] as never);
  vi.mocked(overseerrMediaByTmdb).mockResolvedValue(item as never);
});

const history = async () => (await (await historyGET()).json()).history as Record<string, unknown>[];
const search = () => discoverGET({ nextUrl: new URL("http://x/api/discover?q=d") } as never);

describe("GET /api/history", () => {
  it("sends nobody else's entries without `streams` read", async () => {
    as({ system: "write" });
    expect(await history()).toEqual([]);
  });

  it("cuts a name that is an e-mail address without `system` write", async () => {
    vi.mocked(tautulliStreamHistory).mockResolvedValue([entry("sam@example.com")] as never);
    as({ streams: "read" });
    expect((await history()).map((h) => h.user)).toEqual(["sam"]);
  });

  it("sends others' entries with `streams` read, still without IP, player or bitrate", async () => {
    as({ streams: "read", system: "read" });
    const all = await history();
    expect(all.map((h) => h.user)).toEqual(["Sam Other", "Mia"]);
    for (const h of all) for (const k of ["ipAddress", "player", "platform", "bitrate", "userId"]) expect(h).not.toHaveProperty(k);
  });

  it("includes IP, player and bitrate with `system` write, but the account id for admins only", async () => {
    as({ streams: "read", system: "write" });
    const [first] = await history();
    expect(first).toMatchObject({ ipAddress: "203.0.113.7", player: "Sam's iPad", bitrate: 8000 });
    expect(first).not.toHaveProperty("userId");
    as({}, "admin");
    expect((await history())[0]).toMatchObject({ userId: 42 });
  });
});

describe("GET /api/discover", () => {
  it("403s without `requests` or `library` read, before searching", async () => {
    as({ approvals: "write", streams: "read" });
    expect((await search()).status).toBe(403);
    expect(overseerrSearch).not.toHaveBeenCalled();
  });

  it("searches with `library` read alone", async () => {
    as({ library: "read" });
    expect((await search()).status).toBe(200);
  });

  it("never sends a non-admin the Radarr/Sonarr address", async () => {
    as({ requests: "read" });
    expect(await (await search()).json()).toEqual([{ id: "603", title: "Dune" }]);
    as({}, "admin");
    expect(await (await search()).json()).toEqual([item]);
  });
});

describe("resolveDiscoverItem", () => {
  it("needs `library` read", async () => {
    as({ requests: "write" });
    expect(await resolveDiscoverItem({ kind: "movie", tmdbId: 603 })).toBeNull();
    expect(overseerrMediaByTmdb).not.toHaveBeenCalled();
  });

  it("strips the Radarr/Sonarr address for a non-admin only", async () => {
    as({ library: "read" });
    expect(await resolveDiscoverItem({ kind: "movie", tmdbId: 603 })).toEqual({ id: "603", title: "Dune" });
    as({}, "admin");
    expect(await resolveDiscoverItem({ kind: "movie", tmdbId: 603 })).toEqual(item);
  });
});
