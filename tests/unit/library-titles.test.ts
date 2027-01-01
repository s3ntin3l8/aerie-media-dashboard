import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockHttp, mockClientsRegistry, mockEnv } from "./clientsMocks";

vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn(async () => () => true) }));
vi.mock("@/lib/integrations/http", () => mockHttp());
vi.mock("@/lib/integrations/registry", () => ({ ...mockClientsRegistry(), getServiceConfigs: vi.fn() }));
vi.mock("@/lib/env", () => mockEnv());

import { fetchJson } from "@/lib/integrations/http";
import { getServiceConfigs, getServiceCredentials, getServiceSecret } from "@/lib/integrations/registry";
import { clearCache } from "@/lib/integrations/clients";
import { libraryTitles } from "@/lib/media/library";

beforeEach(() => {
  vi.clearAllMocks();
  clearCache();
  vi.mocked(getServiceCredentials).mockResolvedValue({ baseUrl: "http://svc", apiKey: "key", insecureTls: false } as never);
  vi.mocked(getServiceSecret).mockResolvedValue("secret");
  vi.mocked(getServiceConfigs).mockResolvedValue([{ id: "radarr", active: true }, { id: "sonarr", active: true }] as never);
});

describe("libraryTitles", () => {
  it("reads the kind's own service", async () => {
    vi.mocked(fetchJson).mockImplementation((async (url: string) =>
      url.includes("/api/v3/movie") ? [{ id: 1, tmdbId: 7, title: "Film", year: 2024 }] : url.includes("/api/v3/series") ? [{ id: 2, tvdbId: 9, title: "Show" }] : []) as never);
    const films = await libraryTitles("movie");
    expect(films.ok).toBe(true);
    expect(films.titles).toMatchObject([{ title: "Film", year: 2024, tmdbId: 7 }]);
    expect((await libraryTitles("series")).titles).toMatchObject([{ title: "Show", tvdbId: 9 }]);
  });

  it("trusts the series list when only the cutoff list fails", async () => {
    vi.mocked(fetchJson).mockImplementation((async (url: string) => {
      if (url.includes("/wanted/cutoff")) throw new Error("down");
      return url.includes("/api/v3/series") ? [{ id: 2, tvdbId: 9, title: "Show" }] : [];
    }) as never);
    expect(await libraryTitles("series")).toMatchObject({ ok: true, titles: [{ title: "Show" }] });
  });

  it("is not trusted when the service is off or fails", async () => {
    vi.mocked(getServiceConfigs).mockResolvedValueOnce([]);
    expect(await libraryTitles("movie")).toEqual({ titles: [], ok: false });
    vi.mocked(fetchJson).mockRejectedValue(new Error("down"));
    expect((await libraryTitles("series")).ok).toBe(false);
  });
});
