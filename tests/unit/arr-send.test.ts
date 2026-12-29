import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/integrations/registry", () => ({
  getServiceCredentials: vi.fn(async () => ({ baseUrl: "http://radarr.lan/", apiKey: "key", insecureTls: false })),
  getServiceSecret: vi.fn(),
  getDeploymentSetting: vi.fn(async () => null),
}));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));

import { arrSend } from "@/lib/integrations/clients/arr";

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("arrSend", () => {
  it("sends the method, the key and a JSON body", async () => {
    fetchMock.mockResolvedValue(Response.json({ id: 4 }));
    expect(await arrSend("radarr", "POST", "/api/v3/command", { name: "MoviesSearch" })).toEqual({ id: 4 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://radarr.lan/api/v3/command");
    expect(init).toMatchObject({ method: "POST", body: '{"name":"MoviesSearch"}' });
    expect(init.headers).toMatchObject({ "X-Api-Key": "key", "Content-Type": "application/json" });
  });
  it("takes an empty answer as done and sends no body when there is none", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
    expect(await arrSend("radarr", "POST", "/api/v3/queue/grab/7")).toBeUndefined();
    expect(fetchMock.mock.calls[0][1].body).toBeUndefined();
  });
  it("throws with the upstream's reason", async () => {
    fetchMock.mockResolvedValue(Response.json({ message: "not there" }, { status: 404 }));
    await expect(arrSend("radarr", "DELETE", "/api/v3/queue/7")).rejects.toMatchObject({ status: 404, detail: "not there" });
  });
});
