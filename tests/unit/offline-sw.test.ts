// The caching part of the real public/sw.js, run against a stand-in for the worker's globals.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const ORIGIN = "https://aerie.example.com";

function worker(search: string, stores = new Map<string, Map<string, unknown>>()) {
  const handlers = new Map<string, (event: Record<string, unknown>) => void>();
  const fetch = vi.fn(async (request: { url: string }) => response(`network:${new URL(request.url).pathname}`));
  const key = (r: unknown) => new URL(typeof r === "string" ? r : (r as { url: string }).url, ORIGIN).pathname;
  const open = async (name: string) => {
    const store = stores.get(name) ?? stores.set(name, new Map()).get(name)!;
    return {
      match: async (r: unknown) => store.get(key(r)),
      put: async (r: unknown, value: unknown) => void store.set(key(r), value),
      addAll: async (list: { url: string }[]) => list.forEach((r) => store.set(key(r), response(`stored:${key(r)}`))),
    };
  };
  const self = {
    location: { origin: ORIGIN, href: `${ORIGIN}/sw.js${search}` },
    addEventListener: (type: string, fn: (event: Record<string, unknown>) => void) => handlers.set(type, fn),
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
    caches: { open, keys: async () => [...stores.keys()], delete: async (name: string) => stores.delete(name) },
  };
  class Request {
    url: string;
    constructor(path: string) {
      this.url = new URL(path, ORIGIN).href;
    }
  }
  runInNewContext(readFileSync("public/sw.js", "utf8"), { self, URL, fetch, Request });

  const lifecycle = async (type: string) => {
    const waits: Promise<unknown>[] = [];
    handlers.get(type)!({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  };
  /** What the worker answers, or undefined when it leaves the request alone. */
  const get = (path: string, more: { mode?: string; method?: string } = {}) => {
    let answer: Promise<{ body: string }> | undefined;
    const request = { url: new URL(path, ORIGIN).href, method: "GET", mode: "cors", ...more };
    handlers.get("fetch")!({ request, respondWith: (p: Promise<{ body: string }>) => (answer = p) });
    return answer;
  };
  const stored = () => [...stores.values()].flatMap((store) => [...store.keys()]);
  return { get, lifecycle, fetch, stores, stored };
}

function response(body: string, status = 200) {
  return { body, status, clone: () => response(body, status) };
}

let sw: ReturnType<typeof worker>;
beforeEach(async () => {
  sw = worker("?v=b2");
  await sw.lifecycle("install");
  await sw.lifecycle("activate");
});

describe("a page", () => {
  it("comes from the network and is never stored", async () => {
    const before = sw.stored();
    expect((await sw.get("/requests", { mode: "navigate" }))!.body).toBe("network:/requests");
    expect(sw.stored()).toEqual(before);
  });

  it("is the offline page without a connection, or when a proxy says Aerie is down", async () => {
    sw.fetch.mockRejectedValueOnce(new TypeError("offline"));
    expect((await sw.get("/requests", { mode: "navigate" }))!.body).toBe("stored:/offline.html");
    sw.fetch.mockResolvedValueOnce(response("bad gateway", 502));
    expect((await sw.get("/", { mode: "navigate" }))!.body).toBe("stored:/offline.html");
    sw.fetch.mockResolvedValueOnce(response("broken", 500));
    expect((await sw.get("/", { mode: "navigate" }))!.body).toBe("broken");
  });

  it("fails as usual when there is no offline page", async () => {
    sw.stores.clear();
    sw.fetch.mockRejectedValueOnce(new TypeError("offline"));
    await expect(sw.get("/", { mode: "navigate" })).rejects.toThrow("offline");
  });
});

describe("a static file", () => {
  it("is stored and then served from the store", async () => {
    expect((await sw.get("/_next/static/chunks/a.js"))!.body).toBe("network:/_next/static/chunks/a.js");
    await sw.get("/_next/static/chunks/a.js");
    expect(sw.fetch).toHaveBeenCalledTimes(1);
    expect(sw.stored()).toContain("/_next/static/chunks/a.js");
  });

  it("is not stored when the answer is not a plain success", async () => {
    sw.fetch.mockResolvedValueOnce(response("missing", 404));
    await sw.get("/_next/static/chunks/gone.js");
    expect(sw.stored()).not.toContain("/_next/static/chunks/gone.js");
  });

  it("an icon comes from the network first, the store without a connection", async () => {
    expect((await sw.get("/icon-192.png"))!.body).toBe("network:/icon-192.png");
    sw.fetch.mockRejectedValueOnce(new TypeError("offline"));
    expect((await sw.get("/icon-192.png"))!.body).toBe("network:/icon-192.png");
    sw.stores.clear();
    sw.fetch.mockRejectedValueOnce(new TypeError("offline"));
    await expect(sw.get("/icon.svg")).rejects.toThrow("offline");
  });
});

describe("what is left alone", () => {
  it.each(["/api/snapshot", "/api/requests/mine", "/api/artwork?id=1", "/requests?_rsc=abc", "https://plex.example.com/_next/static/x.js"])("%s", (path) => {
    expect(sw.get(path)).toBeUndefined();
  });

  it("anything that isn't a GET", () => {
    expect(sw.get("/_next/static/a.js", { method: "POST" })).toBeUndefined();
  });
});

describe("a new version", () => {
  it("has a store of its own and deletes the older one", async () => {
    await sw.get("/_next/static/chunks/old.js");
    const next = worker("?v=b3", sw.stores);
    await next.lifecycle("install");
    await next.lifecycle("activate");
    expect([...sw.stores.keys()]).toEqual(["aerie-static-b3"]);
    expect(next.stored()).not.toContain("/_next/static/chunks/old.js");
  });

  it("without a build (next dev) nothing is stored and requests are left alone", async () => {
    const dev = worker("", sw.stores);
    await dev.lifecycle("install");
    await dev.lifecycle("activate");
    expect(sw.stores.size).toBe(0);
    expect(dev.get("/", { mode: "navigate" })).toBeUndefined();
  });
});
