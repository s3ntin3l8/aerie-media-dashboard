import { beforeEach, describe, expect, it, vi } from "vitest";
import { cached, clearTtlCache } from "@/lib/integrations/clients/cache";
import { libraryKey } from "@/lib/media/libraryCache";
import { bustMonitoring } from "@/lib/media/monitoring";

const MINUTE = 60_000;

describe("the library index after a change", () => {
  beforeEach(() => clearTtlCache());

  it("is read again for the service that changed, and kept for the other", async () => {
    const radarr = vi.fn(async () => "movies");
    const sonarr = vi.fn(async () => "series");
    const readBoth = async () => {
      await cached(`${libraryKey("radarr")}index`, MINUTE, radarr);
      await cached(`${libraryKey("sonarr")}index`, MINUTE, sonarr);
    };
    await readBoth();
    bustMonitoring({ kind: "movie", tmdbId: 9104 });
    await readBoth();
    expect([radarr.mock.calls.length, sonarr.mock.calls.length]).toEqual([2, 1]);

    bustMonitoring({ kind: "series", tvdbId: 79201 });
    await readBoth();
    expect([radarr.mock.calls.length, sonarr.mock.calls.length]).toEqual([2, 2]);
  });
});
