import { describe, it, expect } from "vitest";
import { isAlias, neutralArtworkUrl, sourceAlias, sourceFromAlias } from "@/lib/sourceAlias";

describe("source aliases", () => {
  it("round-trips, and leaves other tags alone", () => {
    for (const id of ["tautulli", "jellyfin", "audiobookshelf", "overseerr", "sonarr", "radarr"]) {
      expect(sourceAlias(id)).not.toContain(id);
      expect(isAlias(sourceAlias(id))).toBe(true);
      expect(sourceFromAlias(sourceAlias(id))).toBe(id);
    }
    expect([sourceAlias("arr"), sourceFromAlias("plex"), sourceAlias("toString")]).toEqual(["arr", "plex", "toString"]);
  });

  it("rewrites only artwork links", () => {
    expect(neutralArtworkUrl("/api/artwork?svc=tautulli&kind=avatar&ref=%2Fa")).toBe("/api/artwork?svc=s1&kind=avatar&ref=%2Fa");
    for (const other of ["Sonarr", "https://x/y?svc=sonarr", "/api/artwork?ref=a"]) expect(neutralArtworkUrl(other)).toBe(other);
  });
});
