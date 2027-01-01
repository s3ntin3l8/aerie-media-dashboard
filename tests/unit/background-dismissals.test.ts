// The job's rules, one by one, through its run() and a real database. Only the upstream reads are stubbed.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const reads = vi.hoisted(() => ({ gatusChecks: vi.fn(), arrDiskSpace: vi.fn(), arrHealth: vi.fn(), listenarrHealth: vi.fn(), prometheusDisks: vi.fn(), traefikRoutes: vi.fn() }));
vi.mock("@/lib/integrations/clients/gatus", () => ({ gatusChecks: reads.gatusChecks }));
vi.mock("@/lib/integrations/clients/arr", () => ({ arrDiskSpace: reads.arrDiskSpace, arrHealth: reads.arrHealth }));
vi.mock("@/lib/integrations/clients/service-meta", () => ({ listenarrHealth: reads.listenarrHealth }));
vi.mock("@/lib/integrations/clients/traefik", () => ({ traefikRoutes: reads.traefikRoutes }));
vi.mock("@/lib/integrations/clients/monitoring", () => ({ beszelMetrics: vi.fn(), prometheusDisks: reads.prometheusDisks }));
const registry = vi.hoisted(() => ({ getServiceConfigs: vi.fn(), getAllServiceSecrets: vi.fn(), getDeploymentSetting: vi.fn() }));
vi.mock("@/lib/integrations/registry", async (original) => ({ ...(await original<object>()), ...registry }));

import { dismissalsJob, READ_MS } from "@/lib/background/dismissals";
import { allDismissals, removeDismissal, saveDismissal } from "@/lib/data/dismissals";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import { clearKeyRefusals, noteKeyAnswer } from "@/lib/integrations/keyRefusals";
import { certKey, warningKey } from "@/lib/systemProblems";

const START = Date.parse("2026-10-15T10:00:00Z");
const HOUR = 3_600_000;
let now = START;
const run = () => dismissalsJob.run(new AbortController().signal);
/** Run the job every five minutes for this long. */
const pass = async (ms: number) => {
  for (const end = now + ms; now < end;) {
    now += READ_MS;
    vi.setSystemTime(now);
    await run();
  }
};
const dismiss = (key: string, tone: "bad" | "warn" = "warn", who = "ada") => saveDismissal(who, { key, tone, title: key });
const left = async () => (await allDismissals()).flatMap((p) => p.list.map((d) => d.key));

const config = (id: string) => ({ id, name: id, cat: "automation", active: true, host: `${id}.example.test`, monitoringKey: null });
const beats = (id: string, list: number[]) => reads.gatusChecks.mockResolvedValue([{ key: id, name: id, beats: list }]);
const used = (pct: number) => reads.prometheusDisks.mockResolvedValue([{ mount: "/data", usedBytes: pct, totalBytes: 100 }]);

beforeAll(async () => {
  await ensureDb();
  for (const id of ["ada", "bo"]) await db.insert(schema.users).values({ id, name: id, email: `${id}@example.test`, createdAt: new Date(START) });
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  now = START;
  vi.setSystemTime(now);
  await db.delete(schema.backgroundState);
  await db.delete(schema.preferences);
  clearKeyRefusals();
  for (const read of Object.values(reads)) read.mockReset().mockRejectedValue(new Error("unreachable"));
  registry.getServiceConfigs.mockReset().mockResolvedValue(["plex", "sonarr", "radarr", "listenarr", "gatus", "prometheus", "traefik"].map(config));
  registry.getAllServiceSecrets.mockResolvedValue(new Map());
  registry.getDeploymentSetting.mockResolvedValue(null);
});
afterEach(() => vi.useRealTimers());

describe("when it reads", () => {
  it("reads nothing while nobody has a dismissal, also after the last one was taken back", async () => {
    await pass(HOUR);
    await dismiss("service:plex");
    await removeDismissal("ada", "service:plex");
    await pass(HOUR);
    expect(registry.getServiceConfigs).not.toHaveBeenCalled();
    expect(await db.select().from(schema.backgroundState)).toEqual([]);
  });

  it("reads at most every 5 minutes, and only what was dismissed", async () => {
    beats("plex", [0, 0]);
    await dismiss("service:plex", "bad");
    for (let minute = 0; minute < 10; minute++) {
      vi.setSystemTime(START + minute * 60_000);
      await run();
    }
    expect(reads.gatusChecks).toHaveBeenCalledTimes(2);
    for (const other of [reads.arrHealth, reads.prometheusDisks, reads.traefikRoutes]) expect(other).not.toHaveBeenCalled();
  });

  it("changes nothing when the services can't be read", async () => {
    registry.getServiceConfigs.mockResolvedValue([]);
    await dismiss("service:plex", "bad");
    beats("plex", [1, 1]);
    await pass(HOUR);
    expect(await left()).toEqual(["service:plex"]);
  });
});

describe("a service", () => {
  it("is over when it answers again, for everyone who dismissed it", async () => {
    await dismiss("service:plex", "bad");
    await dismiss("service:plex", "bad", "bo");
    await dismiss("service:sonarr", "bad", "bo");
    beats("plex", [1, 0, 0]);
    await pass(READ_MS);
    expect(await left()).toHaveLength(3);
    beats("plex", [0, 0, 1]);
    await pass(READ_MS);
    expect(await left()).toEqual(["service:sonarr"]);
  });

  it("is not over without an answer, or without results", async () => {
    await dismiss("service:plex", "bad");
    await pass(HOUR);
    beats("plex", []);
    await pass(HOUR);
    beats("other", [1, 1]);
    await pass(HOUR);
    expect(await left()).toEqual(["service:plex"]);
  });
});

describe("a refused key", () => {
  const answer = (accepted: boolean) => noteKeyAnswer("sonarr", { generation: 0, address: "GET /queue", accepted, startedAt: 5 });

  it("is over once the key is accepted, not while nothing is known", async () => {
    await dismiss("key:sonarr", "bad");
    await pass(READ_MS);
    answer(false);
    await pass(READ_MS);
    expect(await left()).toEqual(["key:sonarr"]);
    answer(true);
    await pass(READ_MS);
    expect(await left()).toEqual([]);
  });
});

describe("a disk", () => {
  it("is over below 88%, not before and not when it isn't there", async () => {
    await dismiss("disk:/data");
    await pass(READ_MS);
    for (const pct of [93, 89, 88]) {
      used(pct);
      await pass(READ_MS);
    }
    reads.prometheusDisks.mockResolvedValue([{ mount: "/other", usedBytes: 10, totalBytes: 100 }]);
    await pass(READ_MS);
    expect(await left()).toEqual(["disk:/data"]);
    used(87);
    await pass(READ_MS);
    expect(await left()).toEqual([]);
  });
});

describe("a warning", () => {
  const issue = { svc: "sonarr", type: "warning", source: "UpdateCheck", message: "New update" };
  const key = warningKey(issue);
  const says = (...issues: object[]) => reads.arrHealth.mockResolvedValue(issues);

  it("is over after 24 hours in a row without it", async () => {
    await dismiss(key);
    says({ ...issue, type: "ok" });
    await pass(23 * HOUR);
    expect(await left()).toEqual([key]);
    await pass(2 * HOUR);
    expect(await left()).toEqual([]);
    expect(reads.arrHealth).toHaveBeenCalledWith("sonarr", { stale: false });
    // And nothing is kept about it.
    expect((await db.select().from(schema.backgroundState)).map((r) => r.key)).toEqual(["dismissals:read"]);
  });

  it("starts over when it is there in between", async () => {
    await dismiss(key);
    says();
    await pass(23 * HOUR);
    says(issue);
    await pass(READ_MS);
    says();
    await pass(23 * HOUR);
    expect(await left()).toEqual([key]);
  });

  it("is never over because Sonarr can't be read or Aerie was off", async () => {
    await dismiss(key);
    says();
    await pass(HOUR);
    reads.arrHealth.mockRejectedValue(new Error("unreachable"));
    await pass(48 * HOUR);
    says();
    now += 48 * HOUR;
    await pass(20 * HOUR);
    expect(await left()).toEqual([key]);
    await pass(4 * HOUR);
    expect(await left()).toEqual([]);
  });

  it("doesn't count the time of an earlier dismissal", async () => {
    await dismiss(key);
    says();
    await pass(23 * HOUR);
    await removeDismissal("ada", key);
    now += HOUR;
    vi.setSystemTime(now);
    await dismiss(key);
    await pass(2 * HOUR);
    expect(await left()).toEqual([key]);
  });

  it("asks Listenarr for its own, and knows nothing about a service that is switched off", async () => {
    const own = warningKey({ svc: "listenarr", type: "warning", message: "Audible is down" });
    await dismiss(own);
    await dismiss(key);
    reads.listenarrHealth.mockResolvedValue([]);
    registry.getServiceConfigs.mockResolvedValue([{ ...config("sonarr"), active: false }, config("listenarr")]);
    await pass(25 * HOUR);
    expect(await left()).toEqual([key]);
    expect(reads.arrHealth).not.toHaveBeenCalled();
  });
});

describe("a certificate", () => {
  const cert = (notAfter: number) => ({ notAfter, daysRemaining: 9, domains: ["*.example.test"] });
  const route = (over: object = {}) => ({ via: "traefik", hosts: ["plex.example.test"], tls: true, cert: cert(200), ...over });
  const key = certKey(cert(100));

  it("is over 24 hours after it was renewed", async () => {
    await dismiss(key);
    reads.traefikRoutes.mockResolvedValue([route({ cert: cert(100) })]);
    await pass(25 * HOUR);
    expect(await left()).toEqual([key]);
    reads.traefikRoutes.mockResolvedValue([route()]);
    await pass(23 * HOUR);
    expect(await left()).toEqual([key]);
    await pass(2 * HOUR);
    expect(await left()).toEqual([]);
    expect(reads.traefikRoutes).toHaveBeenCalledWith({ complete: true });
  });

  it("is not over while a proxy can't be read or doesn't say its certificates", async () => {
    await dismiss(key);
    await pass(25 * HOUR);
    for (const routes of [[], [route({ cert: undefined })], [route(), route({ via: "traefik-2", cert: undefined })]]) {
      reads.traefikRoutes.mockResolvedValue(routes);
      await pass(25 * HOUR);
    }
    expect(await left()).toEqual([key]);
  });
});
