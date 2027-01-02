import { describe, it, expect, vi, beforeEach } from "vitest";

// "Watched here this week": who may read it, what it leaves out, and how a row finds its library title.
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({ getServiceSecret: vi.fn(), getServiceConfigs: vi.fn() }));
vi.mock("@/lib/integrations/clients", () => ({ tautulliHomeStats: vi.fn() }));
vi.mock("@/lib/media/library", () => ({ libraryTitles: vi.fn() }));

import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { tautulliHomeStats } from "@/lib/integrations/clients";
import { libraryTitles } from "@/lib/media/library";
import { GET } from "@/app/api/discover/week/route";
import { watchedItems, type WatchedCount } from "@/lib/data/watchedHere";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";

const ask = () => new Request("http://aerie.example/api");

function as(levels: Partial<SectionLevels> = { library: "read" }, role: "admin" | "user" = "user") {
  vi.mocked(getSessionUser).mockResolvedValue({ id: "mia", name: "mia", email: "mia@x", role, groups: [], levels: role === "admin" ? ADMIN_LEVELS : { ...NO_LEVELS, ...levels } });
}

const row = (title: string, usersWatched: number, over: Partial<WatchedCount> = {}): WatchedCount => ({
  title, usersWatched, kind: "movie", year: 2024, art: "/api/artwork?svc=tautulli&ref=%2Fx", ...over,
});
const popular = (rows: WatchedCount[]) => vi.mocked(tautulliHomeStats).mockResolvedValue({ users: [{ name: "Sam Secret", plays: 9 }], popular: rows });
const has = (...titles: { title: string; year?: number; tmdbId?: number; tvdbId?: number; originalTitle?: string }[]) => ({ titles, ok: true });

beforeEach(() => {
  vi.clearAllMocks();
  as();
  vi.mocked(auth).mockResolvedValue({ user: { email: "mia@x" } } as never);
  vi.mocked(getServiceSecret).mockResolvedValue("secret");
  vi.mocked(getServiceConfigs).mockResolvedValue([{ id: "tautulli", active: true }] as never);
  vi.mocked(libraryTitles).mockResolvedValue(has({ title: "Shared", year: 2024, tmdbId: 7 }, { title: "Alone", year: 2024, tmdbId: 8 }));
  popular([row("Alone", 1), row("Shared", 4)]);
});

describe("GET /api/discover/week", () => {
  it("needs a session and `library` read", async () => {
    as({ requests: "write" });
    expect((await GET(ask())).status).toBe(403);
    vi.mocked(auth).mockResolvedValueOnce(null as never);
    expect((await GET(ask())).status).toBe(401);
    expect(tautulliHomeStats).not.toHaveBeenCalled();
  });

  it("drops a title with one viewer and sends a friend no names, numbers or service names", async () => {
    const res = await GET(ask());
    const body = await res.json();
    expect(body).toEqual([{ id: "movie-0", title: "Shared", kind: "movie", year: 2024, tmdbId: 7, art: expect.any(String) }]);
    expect(JSON.stringify(body)).not.toMatch(/tautulli|Sam Secret|usersWatched|Alone/i);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("leaves an admin the artwork as it is", async () => {
    as({}, "admin");
    expect((await (await GET(ask())).json())[0].art).toContain("svc=tautulli");
  });

  it("is empty without Tautulli and on any failure", async () => {
    vi.mocked(getServiceSecret).mockResolvedValueOnce(null);
    expect(await (await GET(ask())).json()).toEqual([]);
    vi.mocked(getServiceConfigs).mockResolvedValueOnce([]);
    expect(await (await GET(ask())).json()).toEqual([]);
    vi.mocked(tautulliHomeStats).mockRejectedValueOnce(new Error("down"));
    expect(await (await GET(ask())).json()).toEqual([]);
  });

  it("keeps the titles, without links, when the library fails", async () => {
    vi.mocked(libraryTitles).mockRejectedValueOnce(new Error("down"));
    expect(await (await GET(ask())).json()).toEqual([{ id: "movie-0", title: "Shared", kind: "movie", year: 2024, art: expect.any(String) }]);
  });
});

describe("watchedItems", () => {
  const titlesOf = (rows: WatchedCount[], library: Parameters<typeof watchedItems>[1]) => watchedItems(rows, library);

  it("puts the most watched first and sends at most 12", () => {
    const rows = Array.from({ length: 14 }, (_, i) => row(`T${i}`, i + 2));
    const out = titlesOf(rows, {});
    expect(out).toHaveLength(12);
    expect(out[0].title).toBe("T13");
    expect(out.at(-1)!.title).toBe("T2");
  });

  it("matches by kind, name and year", () => {
    const library = {
      movie: has({ title: "Dune", year: 1984, tmdbId: 1 }, { title: "Dune", year: 2021, tmdbId: 2 }, { title: "Amélie", originalTitle: "Le Fabuleux", year: 2001, tmdbId: 3 }),
      series: has({ title: "Long Show (2011)", year: 2011, tvdbId: 50 }),
    };
    const out = titlesOf([
      row("Dune", 6, { year: 2021 }),
      row("Le Fabuleux", 5, { year: 2002 }),
      // A series counted under a later season's year still finds its show, and shows the show's year.
      row("Long Show", 4, { kind: "series", year: 2024 }),
    ], library);
    expect(out.map((o) => [o.tmdbId ?? o.tvdbId, o.year])).toEqual([[2, 2021], [3, 2001], [50, 2011]]);
  });

  it("leaves out what the library doesn't have, and leaves an unclear one without a link", () => {
    const library = { movie: has({ title: "Twin", tmdbId: 1 }, { title: "Twin", tmdbId: 2 }, { title: "Old", year: 1950, tmdbId: 3 }) };
    const out = titlesOf([row("Gone", 5), row("Old", 4), row("Twin", 3, { year: undefined })], library);
    expect(out).toEqual([{ id: "movie-2", title: "Twin", kind: "movie", art: expect.any(String) }]);
  });
});
