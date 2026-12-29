import { describe, expect, it } from "vitest";
import { isNotificationKind, mayGetKind } from "@/lib/notifications/kinds";
import { titleHref } from "@/lib/media/titleHref";
import { NO_LEVELS } from "@/lib/auth/sections";

describe("titleHref", () => {
  it("uses the TMDB id for movies and the TVDB id for series", () => {
    expect(titleHref({ kind: "movie", tmdbId: 5, tvdbId: 6 })).toBe("/library/movie/5");
    expect(titleHref({ kind: "series", tmdbId: 5, tvdbId: 6 })).toBe("/library/series/6");
  });
  it("gives no address when there is no page to open", () => {
    expect(titleHref({ kind: "series", tmdbId: 5 })).toBeUndefined();
    expect(titleHref({ kind: "movie", tmdbId: 0 })).toBeUndefined();
    expect(titleHref({ kind: "track", tmdbId: 5, tvdbId: 6 })).toBeUndefined();
  });
});

describe("notification kinds", () => {
  it("need the level behind them; announcements are for everyone", () => {
    expect(mayGetKind(NO_LEVELS, "announcements")).toBe(true);
    expect(mayGetKind({ ...NO_LEVELS, requests: "read" }, "requests")).toBe(false);
    expect(mayGetKind({ ...NO_LEVELS, requests: "write" }, "requests")).toBe(true);
    expect(mayGetKind({ ...NO_LEVELS, approvals: "write" }, "approvals")).toBe(true);
    expect(mayGetKind({ ...NO_LEVELS, approvals: "write" }, "system")).toBe(false);
  });
  it("knows its own names only", () => {
    expect(isNotificationKind("system")).toBe(true);
    expect(isNotificationKind("toString")).toBe(false);
  });
});
