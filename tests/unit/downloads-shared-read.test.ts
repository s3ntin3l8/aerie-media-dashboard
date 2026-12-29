// Next loads a module once for server actions and once more for route handlers. What an action
// clears has to be gone for the route as well, or the page shows a download as it was before.
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: async () => [{ id: "radarr", name: "Radarr", active: true }, { id: "nzbget", name: "NZBGet", active: true }],
  getServiceSecret: async () => "key",
  getServiceCredentials: async (id: string) => ({ baseUrl: `http://${id}.test`, apiKey: "u:p", config: {} }),
}));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: async () => null, forwardAuthHeaders: vi.fn() }));

let status: string;
let down: boolean;
const load = async () => {
  vi.resetModules();
  return { ...(await import("@/lib/media/downloads")), ...(await import("@/lib/media/downloadClients")) };
};

beforeEach(() => {
  status = "DOWNLOADING";
  down = false;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (new URL(url).hostname === "radarr.test") {
      return Response.json({ records: [{ id: 1, downloadId: "7", title: "Film-DEMO", movie: { title: "Film" }, status: "downloading", protocol: "usenet", size: 2, sizeleft: 1 }], totalRecords: 1 });
    }
    if (down) throw new Error("ECONNREFUSED");
    const { method } = JSON.parse(init.body as string);
    return Response.json({ result: method === "listgroups" ? [{ NZBID: 7, Status: status, Parameters: [] }] : {} });
  });
});
afterEach(() => vi.unstubAllGlobals());

it("reads anew in the route after an action has cleared what was read", async () => {
  const route = await load();
  const action = await load();
  expect(route.getDownloads).not.toBe(action.getDownloads);
  route.clearDownloads();
  route.clearClientReads();

  down = true;
  expect((await route.getDownloads()).items[0].client).toBeUndefined();
  down = false;
  action.clearDownloads();
  action.clearClientReads();
  expect((await route.getDownloads()).items[0]).toMatchObject({ state: "downloading", client: { paused: false } });

  status = "PAUSED";
  action.clearDownloads();
  action.clearClientReads();
  expect((await route.getDownloads()).items[0]).toMatchObject({ state: "paused", client: { paused: true } });
});
