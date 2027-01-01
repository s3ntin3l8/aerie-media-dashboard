import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockHttp, mockClientsRegistry, mockEnv } from "./clientsMocks";

vi.mock("@/lib/integrations/http", () => mockHttp());
vi.mock("@/lib/integrations/registry", () => mockClientsRegistry());
vi.mock("@/lib/env", () => mockEnv());

import { fetchJson } from "@/lib/integrations/http";
import { getServiceCredentials } from "@/lib/integrations/registry";
import { overseerrUserQuota } from "@/lib/integrations/clients";

const mockFetchJson = vi.mocked(fetchJson);
const mockGetCreds = vi.mocked(getServiceCredentials);

describe("mapQuota via overseerrUserQuota", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("maps limit=0 to null and passes through every other field", async () => {
    mockGetCreds.mockResolvedValue({ baseUrl: "http://os", apiKey: "key", insecureTls: false });
    mockFetchJson.mockResolvedValue({
      movie: { limit: 0, days: 7, used: 0, remaining: 0, restricted: false },
      tv: { limit: 5, days: 14, used: 2, remaining: 3, restricted: true },
    });

    const result = await overseerrUserQuota(1);

    // movie: limit=0 → null; other fields pass through
    expect(result.movie).toEqual({
      limit: null,
      days: 7,
      used: 0,
      remaining: 0,
      restricted: false,
    });

    // tv: limit=5 stays 5; all other fields pass through
    expect(result.tv).toEqual({
      limit: 5,
      days: 14,
      used: 2,
      remaining: 3,
      restricted: true,
    });
  });
});