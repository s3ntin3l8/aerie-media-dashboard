// A wrong password must not be sent again and again: qBittorrent bans the address that does.
import { scryptSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("node:crypto", async (importOriginal) => {
  const crypto = await importOriginal<typeof import("node:crypto")>();
  const scrypt = vi.fn(crypto.scryptSync);
  return { ...crypto, default: { ...crypto, scryptSync: scrypt }, scryptSync: scrypt };
});

let creds: { baseUrl: string; apiKey: string };
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: async () => [{ id: "qbittorrent", name: "qBittorrent", active: true }],
  getServiceSecret: async () => creds.apiKey,
  getServiceCredentials: async () => ({ ...creds, config: {} }),
}));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: async () => null, forwardAuthHeaders: vi.fn() }));

import { clearClientReads, readClients, RETRY_MS } from "@/lib/media/downloadClients";
import { qbittorrentQueue, qbittorrentStats } from "@/lib/integrations/clients/download";

const MINUTES = 60_000;

/** What the stubbed server does with a sign-in. */
let login: () => Response;
/** The session it accepts. */
let session: string;
let signIns: string[];
let requests: number;
let host = 0;

const welcome = () => new Response("Ok.", { headers: { "set-cookie": `SID=${session}; path=/` } });
const wrong = () => new Response("Fails.");

beforeEach(() => {
  vi.useFakeTimers();
  // A new address each time: what was refused is kept for the whole process.
  creds = { baseUrl: `http://qb-${++host}.test`, apiKey: "admin:s3cret" };
  login = wrong;
  session = "one";
  signIns = [];
  requests = 0;
  clearClientReads();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    requests++;
    if (url.endsWith("/api/v2/auth/login")) {
      signIns.push(init.body as string);
      return login();
    }
    const cookie = (init.headers as Record<string, string>).Cookie;
    if (cookie !== `SID=${session}`) return new Response("Forbidden", { status: 403 });
    return Response.json(url.includes("torrents/info") ? [] : {});
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Reads as the pages do, past the point where a failed client is asked again. */
async function readFor(ms: number) {
  for (let t = 0; t < ms; t += RETRY_MS) {
    await readClients();
    await qbittorrentStats().catch(() => {});
    await vi.advanceTimersByTimeAsync(RETRY_MS);
  }
}

it("derives the account's key once for the requests of one read", async () => {
  login = welcome;
  vi.mocked(scryptSync).mockClear();
  await qbittorrentStats();
  expect(requests).toBeGreaterThan(2);
  expect(scryptSync).toHaveBeenCalledTimes(1);
});

describe.each([
  ["a wrong password up to 5.1", wrong, "invalid credentials"],
  ["a 401", () => new Response("", { status: 401 }), "invalid credentials"],
  ["a banned address", () => new Response("", { status: 403 }), "temporarily banned"],
])("after %s", (_, answer, message) => {
  beforeEach(() => {
    login = answer;
  });

  it("sends one sign-in in 30 minutes, and another after that", async () => {
    await readFor(30 * MINUTES);
    expect(signIns).toHaveLength(1);
    expect(requests).toBe(1);
    await readFor(RETRY_MS);
    expect(signIns).toHaveLength(2);
  });

  it("gives later callers the same error", async () => {
    await expect(qbittorrentStats()).rejects.toThrow(message);
    await expect(qbittorrentStats()).rejects.toThrow(message);
    expect(signIns).toHaveLength(1);
  });
});

describe("a change of the settings", () => {
  it.each([
    ["password", () => (creds = { ...creds, apiKey: "admin:better" })],
    ["user name", () => (creds = { ...creds, apiKey: "root:s3cret" })],
    ["address", () => (creds = { ...creds, baseUrl: `${creds.baseUrl}:8081` })],
  ])("is tried at once: %s", async (_, change) => {
    expect((await readClients()).missing).toBe(true);
    change();
    login = welcome;
    clearClientReads();
    expect((await readClients()).missing).toBe(false);
    await expect(qbittorrentStats()).resolves.toMatchObject({ torrents: 0 });
    expect(signIns).toHaveLength(2);
  });
});

describe("what isn't a refusal", () => {
  it.each([
    ["a 502", () => new Response("Bad gateway", { status: 502 }), "HTTP 502"],
    [
      "a timeout",
      () => {
        throw new DOMException("This operation was aborted", "AbortError");
      },
      "aborted",
    ],
    [
      "an unreachable server",
      () => {
        throw new TypeError("fetch failed");
      },
      "fetch failed",
    ],
  ])("is tried again: %s", async (_, answer, message) => {
    login = answer;
    await expect(qbittorrentStats()).rejects.toThrow(message);
    await expect(qbittorrentStats()).rejects.not.toThrow("invalid credentials");
    expect(signIns).toHaveLength(2);
    login = welcome;
    await expect(qbittorrentStats()).resolves.toBeDefined();
  });
});

describe("a session that ran out", () => {
  it("is renewed with one sign-in", async () => {
    login = welcome;
    await qbittorrentStats();
    session = "two";
    await expect(qbittorrentStats()).resolves.toMatchObject({ torrents: 0 });
    expect(signIns).toHaveLength(2);
  });

  it("sends one sign-in when the password no longer fits", async () => {
    login = welcome;
    await qbittorrentStats();
    session = "two";
    login = wrong;
    await expect(qbittorrentStats()).rejects.toThrow("invalid credentials");
    const sent = requests;
    await readFor(10 * MINUTES);
    expect(signIns).toHaveLength(2);
    expect(requests).toBe(sent);
  });
});

describe("callers at the same time", () => {
  /** The module loaded a second time, as Next does for route handlers. */
  const secondInstance = async () => {
    vi.resetModules();
    return import("@/lib/integrations/clients/download");
  };

  it("share one sign-in and its refusal, also across two module instances", async () => {
    const other = await secondInstance();
    expect(other.qbittorrentQueue).not.toBe(qbittorrentQueue);
    const results = await Promise.allSettled([qbittorrentStats(), qbittorrentQueue(), other.qbittorrentQueue()]);
    expect(results.map((r) => r.status)).toEqual(["rejected", "rejected", "rejected"]);
    expect(signIns).toHaveLength(1);
    const third = await secondInstance();
    await expect(third.qbittorrentQueue()).rejects.toThrow("invalid credentials");
    expect(requests).toBe(1);
  });

  it("renew a session that ran out with one sign-in", async () => {
    login = welcome;
    const other = await secondInstance();
    await Promise.all([qbittorrentStats(), other.qbittorrentStats()]);
    expect(signIns).toHaveLength(1);
    session = "two";
    await Promise.all([qbittorrentStats(), qbittorrentQueue(), other.qbittorrentQueue()]);
    expect(signIns).toHaveLength(2);
  });
});

it("never logs the password", async () => {
  await readFor(2 * MINUTES);
  const logged = JSON.stringify(vi.mocked(console.warn).mock.calls);
  expect(logged).toContain("invalid credentials");
  expect(logged).not.toContain("s3cret");
});
