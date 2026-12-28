import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { NextRequest } from "next/server";

vi.mock("@/lib/integrations/registry", () => ({
  getServiceSecret: vi.fn(), getServiceCredentials: vi.fn(),
  getServiceConfigs: vi.fn(async () => ["tautulli", "jellyfin", "overseerr", "sonarr", "radarr"].map((id) => ({ id, cat: "stream", active: true }))),
}));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn(async () => () => true) }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));

import { GET } from "@/app/api/artwork/route";
import { getServiceConfigs, getServiceCredentials, getServiceSecret } from "@/lib/integrations/registry";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { auth } from "@/auth";

const originalFetch = globalThis.fetch;
const fetchMock = vi.fn();

const creds = (baseUrl: string) =>
  vi.mocked(getServiceCredentials).mockResolvedValue({ baseUrl, apiKey: "k", insecureTls: false } as never);

const get = (svc: string, ref: string, extra = "") =>
  GET({ nextUrl: new URL(`http://localhost/api/artwork?svc=${svc}&ref=${encodeURIComponent(ref)}${extra}`) } as unknown as NextRequest);

beforeEach(() => {
  vi.mocked(auth).mockResolvedValue({ user: { role: "user" } } as never);
  vi.mocked(getServiceSecret).mockResolvedValue(null);
  creds("http://radarr:7878");
  fetchMock.mockResolvedValue({ ok: true, body: "img", headers: new Headers({ "content-type": "image/jpeg" }) });
  globalThis.fetch = fetchMock as never;
});
afterEach(() => {
  vi.clearAllMocks();
  globalThis.fetch = originalFetch;
});

const called = () => fetchMock.mock.calls[0] as [string, RequestInit];

describe.each(["radarr", "sonarr"])("GET /api/artwork for %s", (svc) => {
  it.each([
    ["", "poster-500.jpg"],
    ["&size=small", "poster-250.jpg"],
    ["&size=medium", "poster-500.jpg"],
    ["&size=original", "poster.jpg"],
    ["&size=huge", "poster-500.jpg"],
    ["&kind=backdrop", "fanart.jpg"],
    ["&kind=backdrop&size=small", "fanart.jpg"],
  ])("requests the right file for %j, with the key in a header", async (extra, file) => {
    const res = await get(svc, "/MediaCover/15/poster.jpg", extra);
    expect(res.status).toBe(200);
    const [url, init] = called();
    expect(url).toBe(`http://radarr:7878/api/v3/mediacover/15/${file}`);
    expect(init.headers).toEqual({ "X-Api-Key": "k" });
    expect(init.redirect).toBe("manual");
  });
});

describe("GET /api/artwork *arr refs", () => {
  it.each(["?h=abc123", "?lastWrite=638000000000000000"])("doesn't send %s upstream", async (query) => {
    expect((await get("radarr", `/MediaCover/15/poster.jpg${query}`)).status).toBe(200);
    expect(called()[0]).toBe("http://radarr:7878/api/v3/mediacover/15/poster-500.jpg");
  });

  it("works with a URL base, taken from the service address", async () => {
    creds("https://media.local/radarr/");
    expect((await get("radarr", "/radarr/MediaCover/15/poster.jpg?h=x")).status).toBe(200);
    expect(called()[0]).toBe("https://media.local/radarr/api/v3/mediacover/15/poster-500.jpg");
  });

  it.each([
    "https://evil.com/MediaCover/1/poster.jpg",
    "//evil.com/MediaCover/1/poster.jpg",
    "/api/v3/system/status",
    "/MediaCoverProxy/abc/poster.jpg",
    "/MediaCover/abc/poster.jpg",
    "/MediaCover/1/config.xml",
    "/MediaCover/1/sub/poster.jpg",
    "/MediaCover/../poster.jpg",
    "/x/../MediaCover/1/poster.jpg",
    "/api/v3/system?x=/MediaCover/1/poster.jpg",
  ])("rejects %s without calling upstream", async (ref) => {
    expect((await get("radarr", ref)).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects an unauthenticated caller", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await get("radarr", "/MediaCover/1/poster.jpg")).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails closed on a redirect", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 302, body: null });
    expect((await get("radarr", "/MediaCover/1/poster.jpg")).status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("goes through the service's forward-auth", async () => {
    vi.mocked(getServiceSecret).mockResolvedValue(JSON.stringify({ method: "basic", username: "u", password: "p" }));
    await get("radarr", "/MediaCover/1/poster.jpg");
    expect(called()[1].headers).toEqual({ "X-Api-Key": "k", Authorization: `Basic ${Buffer.from("u:p").toString("base64")}` });
  });
});

describe("GET /api/artwork with a neutral alias", () => {
  it("maps the alias back to the service", async () => {
    expect((await get("s6", "/MediaCover/15/poster.jpg")).status).toBe(200);
    expect(vi.mocked(getServiceCredentials)).toHaveBeenCalledWith("radarr");
    expect(called()[0]).toBe("http://radarr:7878/api/v3/mediacover/15/poster-500.jpg");
  });

  it.each([
    ["s6", "//evil.com/MediaCover/1/poster.jpg"],
    ["s6", "/api/v3/system/status"],
    ["s1", "https://evil.com/a.jpg"],
    ["s4", "//evil.com/a.jpg"],
  ])("keeps the protections for %s with %s", async (alias, ref) => {
    expect((await get(alias, ref)).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("still refuses redirects", async () => {
    await get("s6", "/MediaCover/15/poster.jpg");
    expect(called()[1].redirect).toBe("manual");
  });
});

describe("GET /api/artwork for a service hidden from the person", () => {
  const cover = "/MediaCover/15/poster.jpg";
  beforeEach(() => {
    vi.mocked(getServiceAccess).mockResolvedValue((s) => s.id !== "sonarr");
  });
  afterEach(() => {
    vi.mocked(getServiceAccess).mockResolvedValue(() => true);
  });

  it("answers exactly like an unknown service, without calling upstream", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "user", groups: ["friends"] } } as never);
    const [hidden, unknown] = [await get("sonarr", cover), await get("nope", cover)];
    expect(getServiceAccess).toHaveBeenCalledWith({ role: "user", groups: ["friends"] });
    expect([hidden.status, await hidden.text()]).toEqual([404, "unknown service"]);
    expect([unknown.status, await unknown.text()]).toEqual([404, "unknown service"]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers the same for a service that is switched off", async () => {
    vi.mocked(getServiceConfigs).mockResolvedValueOnce([{ id: "radarr", cat: "stream", active: false }] as never);
    const res = await get("radarr", cover);
    expect([res.status, await res.text()]).toEqual([404, "unknown service"]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("still serves a visible service, and the neutral links the data carries", async () => {
    expect((await get("radarr", cover)).status).toBe(200);
    expect((await get("s5", cover)).status).toBe(200);
  });

  it("doesn't restrict an admin", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "admin" } } as never);
    expect((await get("sonarr", cover)).status).toBe(200);
  });
});
