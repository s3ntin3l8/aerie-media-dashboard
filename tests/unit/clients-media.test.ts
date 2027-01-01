import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockHttp, mockClientsRegistry, mockEnv } from "./clientsMocks";

vi.mock("@/lib/integrations/http", () => mockHttp());
vi.mock("@/lib/integrations/registry", () => mockClientsRegistry());
vi.mock("@/lib/env", () => mockEnv());

import { fetchJson } from "@/lib/integrations/http";
import { getServiceCredentials } from "@/lib/integrations/registry";
import { clearCache, tautulliHomeStats, overseerrTrending, jellyfinNowPlaying, audiobookshelfNowPlaying } from "@/lib/integrations/clients";

const mockJson = vi.mocked(fetchJson);
beforeEach(() => {
  vi.clearAllMocks();
  clearCache();
  vi.mocked(getServiceCredentials).mockResolvedValue({ baseUrl: "http://svc", apiKey: "key", insecureTls: false } as never);
});

describe("tautulliHomeStats", () => {
  it("extracts top users and merged top media", async () => {
    mockJson.mockResolvedValue({ response: { data: [
      { stat_id: "top_users", rows: [{ friendly_name: "Ada", user_id: 7, total_plays: 5 }, { friendly_name: "Local", user_id: 0, total_plays: 1 }] },
      { stat_id: "top_movies", rows: [{ title: "Dune", total_plays: 3, thumb: "t1" }] },
      { stat_id: "top_tv", rows: [{ title: "Show", total_plays: 9 }] },
    ] } } as never);
    const s = await tautulliHomeStats();
    expect(s.users[0]).toEqual({ name: "Ada", plays: 5, userId: "7" });
    expect(s.users[1].userId).toBeUndefined(); // 0 is the anonymous user
    expect(s.media[0].title).toBe("Show"); // highest plays first
    expect(s.media.find((m) => m.title === "Dune")?.art).toContain("/api/artwork");
  });
});

describe("tautulliHomeStats popular", () => {
  it("returns the popular rows with their viewer counts, asking for enough of them", async () => {
    mockJson.mockResolvedValue({ response: { data: [
      { stat_id: "popular_movies", rows: [{ title: "Dune", year: 2021, users_watched: "3", thumb: "t1" }, { title: "Alone", year: 2020 }] },
      { stat_id: "popular_tv", rows: [{ title: "Show", year: "", users_watched: 2, grandparent_thumb: "t2" }] },
    ] } } as never);
    const { popular } = await tautulliHomeStats();
    expect(popular).toEqual([
      { title: "Dune", year: 2021, kind: "movie", art: "/api/artwork?svc=tautulli&ref=t1", usersWatched: 3 },
      { title: "Alone", year: 2020, kind: "movie", art: undefined, usersWatched: 0 },
      { title: "Show", year: undefined, kind: "series", art: "/api/artwork?svc=tautulli&ref=t2", usersWatched: 2 },
    ]);
    expect(mockJson.mock.calls[0][0]).toContain("time_range=7&stats_count=25");
  });
});

describe("overseerrTrending", () => {
  it("keeps only movie/tv discover results", async () => {
    mockJson.mockResolvedValue({ results: [
      { id: 1, mediaType: "movie", title: "M", posterPath: "/p" },
      { id: 2, mediaType: "person", name: "P" },
      { id: 3, mediaType: "tv", name: "T" },
    ] } as never);
    const items = await overseerrTrending();
    expect(items).toHaveLength(2);
  });
});

describe("jellyfinNowPlaying", () => {
  it("maps active sessions, ignoring idle ones", async () => {
    mockJson.mockResolvedValue([
      { NowPlayingItem: { Type: "Movie", Id: "i1", Name: "Film", RunTimeTicks: 36_000_000_000, MediaStreams: [{ Type: "Video", Codec: "h264" }, { Type: "Audio", Codec: "aac" }] }, PlayState: { PositionTicks: 18_000_000_000, PlayMethod: "DirectPlay" }, RemoteEndPoint: "1.2.3.4:5", UserName: "Ada", UserId: "a1b2" },
      { /* idle session, no NowPlayingItem */ },
    ] as never);
    const np = await jellyfinNowPlaying();
    expect(np[0].sourceUserId).toBe("a1b2");
    expect(np).toHaveLength(1);
    expect(np[0]).toMatchObject({ kind: "movie", src: "jellyfin" });
  });
});

describe("audiobookshelfNowPlaying", () => {
  it("maps online users with a session", async () => {
    mockJson.mockResolvedValue({ usersOnline: [
      { username: "Ada", session: { id: "s1", displayTitle: "Book", displayAuthor: "Author", duration: 3600, currentTime: 100 } },
      { username: "idle" /* no session */ },
    ] } as never);
    const np = await audiobookshelfNowPlaying();
    expect(np).toHaveLength(1);
    expect(np[0]).toMatchObject({ kind: "track", src: "audiobookshelf", title: "Book" });
  });
});
