// The version check is the only regular call to some services, so it also learns whether the key still works.
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ host: 0, key: "right" as string | null }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `http://${id}-${state.host}.test`, apiKey: state.key, insecureTls: false })),
  getServiceSecret: vi.fn(async () => null),
}));

import { detectVersion, probeVersion } from "@/lib/integrations/clients/version";
import { clearKeyRefusals, isKeyAccepted, isKeyRefused } from "@/lib/integrations/keyRefusals";

/** Paths that answer whatever the key is. */
const OPEN = ["/api/v1/status", "/api/swagger.json"];
let wrongPassword: () => Response;
let paths: string[];

beforeEach(() => {
  state.host++;
  state.key = "admin:right";
  paths = [];
  clearKeyRefusals();
  wrongPassword = () => new Response("Fails.");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const { pathname } = new URL(url);
    paths.push(pathname);
    const right = `${url} ${JSON.stringify(init.headers)} ${init.body} ${atob(/Basic ([\w=+/]+)/.exec(JSON.stringify(init.headers))?.[1] ?? "")}`.includes("right");
    if (pathname === "/api/v2/auth/login") return right ? new Response("Ok.", { headers: { "set-cookie": "SID=1; path=/" } }) : wrongPassword();
    if (pathname === "/api/v2/app/version") return new Response("v5.0.1");
    if (!right && !OPEN.includes(pathname)) return new Response("", { status: 401 });
    return Response.json({ version: "1.2.3", currentVersion: "1.2.3", ServerVersion: "1.2.3", info: { version: "1.2.3" }, data: { bazarr_version: "1.2.3" }, result: "1.2.3" });
  });
});
afterEach(() => vi.unstubAllGlobals());

it.each(["prowlarr", "whisparr", "bazarr", "nzbget", "nzbhydra", "qbittorrent", "agregarr", "wizarr", "portainer"])("notices when %s refuses its key, and when it takes one again", async (id) => {
  expect(await detectVersion(id)).toBeTruthy();
  expect([isKeyAccepted(id), isKeyRefused(id)]).toEqual([true, false]);
  state.key = "admin:wrong";
  await detectVersion(id);
  expect(isKeyRefused(id)).toBe(true);
  state.key = "admin:right";
  await detectVersion(id);
  expect(isKeyRefused(id)).toBe(false);
});

it("still reads the version of a service whose version needs no key", async () => {
  state.key = "admin:wrong";
  expect(await detectVersion("wizarr")).toBe("1.2.3");
  state.key = null;
  clearKeyRefusals();
  paths = [];
  expect(await detectVersion("wizarr")).toBe("1.2.3");
  expect(paths).toEqual(["/api/swagger.json"]);
  expect(isKeyRefused("wizarr")).toBe(false);
});

it("doesn't take LazyLibrarian's answer for an accepted key: it is a 200 for a wrong one too", async () => {
  await detectVersion("lazylibrarian");
  expect(isKeyAccepted("lazylibrarian")).toBe(false);
});

it("counts a 401 from qBittorrent's sign-in, but not a temporary ban", async () => {
  state.key = "admin:wrong";
  wrongPassword = () => new Response("", { status: 403 });
  expect(await detectVersion("qbittorrent")).toBeNull();
  expect(isKeyRefused("qbittorrent")).toBe(false);
  wrongPassword = () => new Response("", { status: 401 });
  await detectVersion("qbittorrent");
  expect(isKeyRefused("qbittorrent")).toBe(true);
});

it("remembers nothing about an address that is only being tried", async () => {
  await probeVersion("http://new.test", "admin:wrong", "prowlarr");
  expect(isKeyRefused("prowlarr")).toBe(false);
});
