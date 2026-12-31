// The job `slowdown` against a real database. Only `fetch` is stubbed: it plays
// NZBGet, qBittorrent, Tautulli and Jellyfin.
import { rmSync } from "node:fs";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// A file, not :memory:, so that a restart (new modules, new connection) finds the same database.
const databaseUrl = vi.hoisted(() => {
  const url = `file:${process.env.TMPDIR ?? "/tmp"}/aerie-slowdown-${process.pid}-${Date.now()}.db`;
  process.env.DATABASE_URL = url;
  vi.resetModules();
  return url;
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const admin = vi.hoisted(() => vi.fn(async () => ({ id: "boss", name: "Boss" })));
vi.mock("@/lib/auth/requireAdmin", () => ({ requireAdmin: admin }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));

import { getSlowdown, setSlowdown } from "@/app/(portal)/admin/actions";
import { downloadsSlowed, saveSlowdownSetting, slowdownJob } from "@/lib/background/slowdown";
import { encrypt } from "@/lib/crypto";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";

const START = new Date("2026-10-15T10:00:00Z").getTime();
const MIN = 60_000;
let minute = 0;

/** What the upstreams are doing. */
const world = {
  nzbKbps: 0,
  qbitAlt: 0,
  tautulli: "nobody" as "nobody" | "outside" | "home" | "paused" | "broken",
  jellyfin: "nobody" as "nobody" | "outside" | "broken",
  down: new Set<string>(),
  /** Writes that arrive, but whose answer is lost. */
  lost: new Set<string>(),
  /** Answers reads, but refuses every change with this status. */
  refuses: new Map<string, number>(),
  /** Changes that were refused. */
  refused: [] as string[],
  writes: [] as string[],
  /** qBittorrent before 4.5: only the toggle. */
  oldQbit: false,
};

const json = (body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { headers });

async function upstream(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input));
  const host = url.hostname.split(".")[0];
  if (world.down.has(host)) throw new Error("connection refused");
  const refusal = () => {
    const status = world.refuses.get(host);
    if (status === undefined) return null;
    world.refused.push(host);
    return new Response("", { status });
  };
  const answer = (body: Response) => {
    if (world.lost.has(host)) throw new Error("timed out");
    return body;
  };
  if (host === "nzbget") {
    const { method, params } = JSON.parse(String(init?.body));
    if (method === "status") return json({ result: { DownloadLimit: world.nzbKbps * 1024 } });
    const no = refusal();
    if (no) return no;
    world.nzbKbps = params[0];
    world.writes.push(`nzbget ${params[0]}`);
    return answer(json({ result: true }));
  }
  if (host === "qbittorrent") {
    if (url.pathname.endsWith("/auth/login")) return new Response("Ok.", { headers: { "set-cookie": "SID=1" } });
    if (url.pathname.endsWith("/speedLimitsMode")) return json(world.qbitAlt);
    const no = refusal();
    if (no) return no;
    if (url.pathname.endsWith("/toggleSpeedLimitsMode")) world.qbitAlt = 1 - world.qbitAlt;
    else if (world.oldQbit) return new Response("", { status: 404 });
    else world.qbitAlt = Number(new URLSearchParams(String(init?.body)).get("mode"));
    world.writes.push(`qbittorrent ${world.qbitAlt}`);
    return answer(new Response(""));
  }
  if (host === "tautulli") {
    if (world.tautulli === "broken") throw new Error("connection refused");
    const session = {
      outside: { location: "wan", local: "0", state: "playing" },
      paused: { location: "wan", local: "0", state: "paused" },
      home: { location: "lan", local: "1", state: "playing" },
    };
    const sessions = world.tautulli === "nobody" ? [] : [{ session_key: "1", title: "A film", media_type: "movie", user: "u", player: "p", ...session[world.tautulli] }];
    return json({ response: { data: { sessions } } });
  }
  if (world.jellyfin === "broken") throw new Error("connection refused");
  return json(world.jellyfin === "outside" ? [{ Id: "s", NowPlayingItem: { Id: "i", Name: "A film", Type: "Movie" }, RemoteEndPoint: "203.0.113.5" }] : []);
}

/** New modules and a new connection: nothing but the database is left. */
const restarted = async () => {
  vi.stubEnv("DATABASE_URL", databaseUrl);
  vi.resetModules();
  const { slowdownJob: job } = await import("@/lib/background/slowdown");
  return () => job.run(new AbortController().signal);
};

const run = () => slowdownJob.run(new AbortController().signal);
/** Run the job once a minute until `to` minutes after the start. */
const until = async (to: number, job = run) => {
  while (minute < to) {
    minute++;
    vi.setSystemTime(START + minute * MIN);
    await job();
  }
};
const limits = () => [world.nzbKbps, world.qbitAlt];
const log = async () => (await db.select().from(schema.actionLog)).map((r) => `${r.userName}: ${r.action} ${r.serviceId}${r.ok ? "" : " failed"}`);
/** Someone watches from outside long enough for both clients to be slowed. */
const slowed = async () => {
  world.tautulli = "outside";
  await until(minute + 2);
  expect(limits()).toEqual([5000, 1]);
  world.writes.length = 0;
};
const leave = () => {
  world.tautulli = "nobody";
  return until(minute + 6);
};

beforeAll(async () => {
  await ensureDb();
  for (const [i, id] of ["nzbget", "qbittorrent", "tautulli", "jellyfin"].entries()) {
    const service = { id, name: id, cat: "automation", icon: "download", host: `${id}.test`, baseUrl: `http://${id}.test`, sortOrder: i };
    await db.insert(schema.services).values(service);
    const secret = encrypt(id === "qbittorrent" || id === "nzbget" ? "user:pass" : "key"); // pragma: allowlist secret
    await db.insert(schema.serviceSecrets).values({ serviceId: id, kind: "apiKey", updatedAt: new Date(), ...secret });
  }
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
  minute = 0;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(upstream));
  await db.delete(schema.backgroundState);
  await db.delete(schema.actionLog);
  Object.assign(world, { nzbKbps: 0, qbitAlt: 0, tautulli: "nobody", jellyfin: "nobody", writes: [], refused: [], oldQbit: false });
  world.down.clear();
  world.lost.clear();
  world.refuses.clear();
  await saveSlowdownSetting({ on: true, nzbgetKbps: 5000 });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(() => rmSync(databaseUrl.slice(5), { force: true }));

// Many runs of the job, each writing to a database file: slow when the disk is busy.
vi.setConfig({ testTimeout: 30_000 });

describe("slowing down", () => {
  it("does nothing until it is turned on", async () => {
    await db.delete(schema.deploymentSettings);
    world.tautulli = "outside";
    await until(5);
    expect(world.writes).toEqual([]);
    expect((await getSlowdown()).on).toBe(false);
  });

  it("stays off with a setting it can't read", async () => {
    await db.update(schema.deploymentSettings).set({ value: "{" });
    world.tautulli = "outside";
    await until(5);
    expect(world.writes).toEqual([]);
  });

  it("changes nothing for a client that doesn't say what its limit is", async () => {
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (/speedLimitsMode$/.test(String(url))) return json("?");
      if (/"status"/.test(String(init?.body))) return json({ result: {} });
      return upstream(url, init);
    });
    world.tautulli = "outside";
    await until(3);
    expect(world.writes).toEqual([]);
  });

  it("slows after a minute of watching and speeds up 5 minutes after it ends, logged as Aerie", async () => {
    world.nzbKbps = 20_000;
    world.tautulli = "outside";
    await until(1);
    expect(world.writes).toEqual([]);
    await until(2);
    expect(limits()).toEqual([5000, 1]);
    expect(await downloadsSlowed()).toBe(true);
    world.tautulli = "nobody";
    await until(6);
    expect(limits()).toEqual([5000, 1]);
    await until(7);
    expect(limits()).toEqual([20_000, 0]);
    expect(await downloadsSlowed()).toBe(false);
    expect((await log()).sort()).toEqual([
      "Aerie: Lift download limit nzbget",
      "Aerie: Lift download limit qbittorrent",
      "Aerie: Slow down downloads nzbget",
      "Aerie: Slow down downloads qbittorrent",
    ]);
  });

  it("uses the toggle of a qBittorrent older than 4.5, and only when the state differs", async () => {
    world.oldQbit = true;
    await slowed();
    await leave();
    expect(limits()).toEqual([0, 0]);
    const { qbittorrentSetAltLimits } = await import("@/lib/integrations/clients/download");
    world.writes.length = 0;
    await qbittorrentSetAltLimits(0);
    expect(world.writes).toEqual([]);
  });

  it("counts a Jellyfin stream from outside", async () => {
    world.jellyfin = "outside";
    await until(2);
    expect(limits()).toEqual([5000, 1]);
  });

  it.each(["home", "paused"] as const)("ignores a stream that is %s", async (kind) => {
    world.tautulli = kind;
    await until(10);
    expect(world.writes).toEqual([]);
  });

  it("ignores a stream shorter than a minute", async () => {
    world.tautulli = "outside";
    await until(1);
    world.tautulli = "nobody";
    await until(2);
    world.tautulli = "outside";
    await until(3);
    expect(world.writes).toEqual([]);
  });

  it("leaves a stricter NZBGet limit, and alternative limits that were on already, alone for good", async () => {
    world.nzbKbps = 1000;
    world.qbitAlt = 1;
    world.tautulli = "outside";
    await until(3);
    await leave();
    expect(world.writes).toEqual([]);
    expect(limits()).toEqual([1000, 1]);
    expect(await downloadsSlowed()).toBe(false);
  });
});

describe("a person wins", () => {
  it("keeps the value set by hand, never puts the old one over it, and may slow the next viewer", async () => {
    world.nzbKbps = 20_000;
    await slowed();
    Object.assign(world, { nzbKbps: 8000, qbitAlt: 0 });
    await until(minute + 3);
    expect(await downloadsSlowed()).toBe(false);
    await leave();
    expect(world.writes).toEqual([]);
    expect(limits()).toEqual([8000, 0]);
    await slowed();
    await leave();
    expect(limits()).toEqual([8000, 0]);
  });

  it("keeps it when the setting is turned off", async () => {
    await slowed();
    Object.assign(world, { nzbKbps: 8000, qbitAlt: 0 });
    expect(await setSlowdown(false, 5000)).toEqual({ removed: true });
    expect(world.writes).toEqual([]);
    expect(limits()).toEqual([8000, 0]);
  });

  it("keeps it when the streams can't be read", async () => {
    await slowed();
    world.nzbKbps = 8000;
    world.tautulli = "broken";
    await until(minute + 20);
    expect(world.writes).toEqual(["qbittorrent 0"]);
    expect(world.nzbKbps).toBe(8000);
  });

  it("keeps it after a restart", async () => {
    await slowed();
    world.nzbKbps = 0;
    world.tautulli = "nobody";
    await until(minute + 6, await restarted());
    expect(world.writes).toEqual(["qbittorrent 0"]);
    expect(world.nzbKbps).toBe(0);
  });
});

describe("never staying slow", () => {
  it("removes its limits after a restart", async () => {
    world.nzbKbps = 20_000;
    await slowed();
    world.tautulli = "nobody";
    await until(minute + 6, await restarted());
    expect(limits()).toEqual([20_000, 0]);
  });

  it("changes nothing while the streams can't be read, and removes its limits after 15 minutes", async () => {
    await slowed();
    world.tautulli = "broken";
    await until(minute + 15);
    expect(world.writes).toEqual([]);
    await until(minute + 1);
    expect(limits()).toEqual([0, 0]);
  });

  it("still slows when the other list shows a viewer", async () => {
    world.tautulli = "broken";
    world.jellyfin = "outside";
    await until(2);
    expect(limits()).toEqual([5000, 1]);
  });

  it("handles a client that doesn't respond on its own, and tries again", async () => {
    await slowed();
    world.down.add("nzbget");
    await leave();
    expect(limits()).toEqual([5000, 0]);
    world.down.clear();
    await until(minute + 1);
    expect(limits()).toEqual([0, 0]);
  });

  it("leaves a removed client alone without complaint, and removes its limit once it is back", async () => {
    await slowed();
    const [row] = await db.select().from(schema.services).where(eq(schema.services.id, "nzbget"));
    await db.delete(schema.services).where(eq(schema.services.id, "nzbget"));
    const again = await restarted();
    world.tautulli = "nobody";
    await until(minute + 6, again);
    expect(limits()).toEqual([5000, 0]);
    expect(console.warn).not.toHaveBeenCalled();
    await db.insert(schema.services).values(row);
    await until(minute + 1, await restarted());
    expect(limits()).toEqual([0, 0]);
  });

  it("starts the minute again after a gap in what it saw", async () => {
    world.tautulli = "outside";
    await until(1);
    world.tautulli = "broken";
    await until(5);
    world.tautulli = "outside";
    await until(6);
    expect(world.writes).toEqual([]);
    await until(7);
    expect(limits()).toEqual([5000, 1]);
  });

  it("starts the minute again after a single run that couldn't read the streams", async () => {
    world.tautulli = "outside";
    await until(1);
    world.tautulli = "broken";
    await until(2);
    world.tautulli = "outside";
    await until(3);
    expect(world.writes).toEqual([]);
    await until(4);
    expect(limits()).toEqual([5000, 1]);
  });

  it("removes a limit whose answer got lost", async () => {
    world.lost.add("nzbget").add("qbittorrent");
    world.tautulli = "outside";
    await until(2);
    expect(limits()).toEqual([5000, 1]);
    expect(await log()).toContain("Aerie: Slow down downloads nzbget failed");
    world.lost.clear();
    await leave();
    expect(limits()).toEqual([0, 0]);
  });

  it("sends again what never arrived", async () => {
    world.tautulli = "outside";
    await until(1);
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (/"rate"/.test(String(init?.body)) || /setSpeedLimitsMode/.test(String(url))) throw new Error("reset");
      return upstream(url, init);
    });
    await until(2);
    expect(limits()).toEqual([0, 0]);
    vi.mocked(fetch).mockImplementation(upstream);
    await until(3);
    expect(limits()).toEqual([5000, 1]);
  });

  it("takes on a changed limit, and drops its own when the new one is no stricter", async () => {
    world.nzbKbps = 20_000;
    await slowed();
    await setSlowdown(true, 3000);
    await until(minute + 1);
    expect(world.nzbKbps).toBe(3000);
    await setSlowdown(true, 30_000);
    await until(minute + 1);
    expect(world.nzbKbps).toBe(20_000);
  });
});

describe("a refused change", () => {
  const entries = async (client = "nzbget") => (await log()).filter((l) => l.includes(client));
  const slowFailed = "Aerie: Slow down downloads nzbget failed";
  const liftFailed = "Aerie: Lift download limit nzbget failed";

  it("is logged once in an hour, and still sent every minute", async () => {
    world.refuses.set("nzbget", 401);
    world.tautulli = "outside";
    await until(61);
    expect(world.refused).toHaveLength(60);
    expect(await entries()).toEqual([slowFailed]);
    expect(await downloadsSlowed()).toBe(true); // qBittorrent took it
  });

  it("is logged again when the error changes", async () => {
    world.tautulli = "outside";
    for (const status of [401, 500, 401]) {
      world.refuses.set("nzbget", status);
      await until(minute + 5);
    }
    expect(await entries()).toEqual([slowFailed, slowFailed, slowFailed]);
  });

  it("is a removal that stays one entry, goes through within a minute, and is logged anew afterwards", async () => {
    await slowed();
    await db.delete(schema.actionLog);
    world.refuses.set("nzbget", 401);
    await leave();
    await until(minute + 30);
    expect(await entries()).toEqual([liftFailed]);
    world.refuses.clear();
    await until(minute + 1);
    expect(world.nzbKbps).toBe(0);
    expect(await entries()).toEqual([liftFailed, "Aerie: Lift download limit nzbget"]);

    await slowed();
    await db.delete(schema.actionLog);
    world.refuses.set("nzbget", 401);
    await leave();
    expect(await entries()).toEqual([liftFailed]);
  });

  it("is logged anew after the admin's removal worked", async () => {
    await slowed();
    world.refuses.set("nzbget", 401);
    await leave();
    world.refuses.clear();
    await setSlowdown(false, 5000);
    await setSlowdown(true, 5000);
    await slowed();
    await db.delete(schema.actionLog);
    world.refuses.set("nzbget", 401);
    await leave();
    expect(await entries()).toEqual([liftFailed]);
  });

  it("is logged anew after a slow-down whose answer was lost turns out to have worked", async () => {
    world.lost.add("nzbget");
    world.tautulli = "outside";
    await until(3);
    world.lost.clear();
    expect(await entries()).toEqual([slowFailed]);
    await setSlowdown(true, 3000);
    world.lost.add("nzbget");
    await until(5);
    expect(world.nzbKbps).toBe(3000);
    expect(await entries()).toEqual([slowFailed, slowFailed]);
  });

  it("forgets the failure of a removal whose answer was lost once it turns out to have worked", async () => {
    await slowed();
    world.lost.add("nzbget");
    world.tautulli = "nobody";
    await until(minute + 5); // the removal is sent, its answer lost
    const kept = async () => (await db.select().from(schema.backgroundState)).filter((r) => r.key.includes("failed:nzbget"));
    expect(await kept()).toHaveLength(1);
    await until(minute + 1);
    expect(await kept()).toEqual([]);
  });

  it("isn't logged again after a restart", async () => {
    world.refuses.set("nzbget", 401);
    world.tautulli = "outside";
    await until(5);
    await until(10, await restarted());
    expect(world.refused.length).toBeGreaterThan(5);
    expect(await entries()).toEqual([slowFailed]);
  });
});

describe("the setting", () => {
  it("turned off removes the limits straight away, logged under the admin", async () => {
    await slowed();
    await db.delete(schema.actionLog);
    expect(await setSlowdown(false, 5000)).toEqual({ removed: true });
    expect(limits()).toEqual([0, 0]);
    expect((await log()).sort()).toEqual(["Boss: Lift download limit nzbget", "Boss: Lift download limit qbittorrent"]);
  });

  it("turned off records a refused removal under the admin every time", async () => {
    await slowed();
    await db.delete(schema.actionLog);
    world.refuses.set("nzbget", 401);
    await setSlowdown(false, 5000);
    await setSlowdown(false, 5000);
    expect((await log()).filter((l) => l === "Boss: Lift download limit nzbget failed")).toHaveLength(2);
  });

  it("says when a limit couldn't be removed yet, and the job removes it later", async () => {
    await slowed();
    world.down.add("qbittorrent");
    expect(await setSlowdown(false, 5000)).toEqual({ removed: false });
    expect(limits()).toEqual([0, 1]);
    world.down.clear();
    await until(minute + 1);
    expect(limits()).toEqual([0, 0]);
  });

  it("turned off during a run leaves no limit on", async () => {
    world.tautulli = "outside";
    await until(1);
    vi.setSystemTime(START + 2 * MIN);
    await Promise.all([run(), setSlowdown(false, 5000)]);
    expect(limits()).toEqual([0, 0]);
  });

  it("tells which clients there are, and refuses what is no limit or no admin", async () => {
    expect(await getSlowdown()).toEqual({ on: true, nzbgetKbps: 5000, clients: { nzbget: true, qbittorrent: true } });
    await expect(setSlowdown(true, 0)).rejects.toThrow("Not a speed limit");
    await expect(setSlowdown(true, 1.5)).rejects.toThrow("Not a speed limit");
    admin.mockRejectedValueOnce(new Error("Forbidden"));
    await expect(setSlowdown(false, 5000)).rejects.toThrow("Forbidden");
  });
});
