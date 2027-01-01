// The three jobs against a real database. The upstream reads and the sending are stubbed.
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it, vi } from "vitest";

import { rmSync } from "node:fs";

// A file, not :memory:, so that a restart (new modules, new connection) finds the same database.
const databaseUrl = vi.hoisted(() => {
  const url = `file:${process.env.TMPDIR ?? "/tmp"}/aerie-background-${process.pid}-${Date.now()}.db`;
  process.env.DATABASE_URL = url;
  // The setup file already loaded lib/env with the in-memory address.
  vi.resetModules();
  return url;
});
const reads = vi.hoisted(() => ({ gatusChecks: vi.fn(), arrDiskSpace: vi.fn(), beszelMetrics: vi.fn(), prometheusDisks: vi.fn() }));
vi.mock("@/lib/integrations/clients/gatus", () => ({ gatusChecks: reads.gatusChecks }));
vi.mock("@/lib/integrations/clients/arr", () => ({ arrDiskSpace: reads.arrDiskSpace }));
vi.mock("@/lib/integrations/clients/monitoring", () => ({ beszelMetrics: reads.beszelMetrics, prometheusDisks: reads.prometheusDisks }));
const registry = vi.hoisted(() => ({ getServiceConfigs: vi.fn(), getAllServiceSecrets: vi.fn(), getDeploymentSetting: vi.fn() }));
vi.mock("@/lib/integrations/registry", async (original) => ({ ...(await original<object>()), ...registry }));
const viewers = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/storedViewer", async (original) => {
  const real = await original<typeof import("@/lib/auth/storedViewer")>();
  return { ...real, storedViewers: viewers.mockImplementation(real.storedViewers) };
});
const notify = vi.hoisted(() => vi.fn());
vi.mock("@/lib/notifications/send", () => ({ notify }));

import { announcementsJob } from "@/lib/background/announcements";
import { diskLevel, disksJob } from "@/lib/background/disks";
import { JOBS } from "@/lib/background/jobs";
import { QUIET_MS, servicesJob } from "@/lib/background/services";
import type { Job } from "@/lib/background/scheduler";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";

const START = new Date("2026-10-15T10:00:00Z").getTime();
const MIN = 60_000;
let minute = 0;

const run = (job: Job) => job.run(new AbortController().signal);
/** Run the job once a minute until `to` minutes after the start. */
const until = async (job: Job, to: number) => {
  while (minute < to) {
    minute++;
    vi.setSystemTime(START + minute * MIN);
    await run(job);
  }
};
const titles = () => notify.mock.calls.map(([m]) => m.title);
const to = (i = 0) => [...notify.mock.calls[i][0].userIds].sort();

const config = (id: string, cat: string) => ({ id, name: id[0].toUpperCase() + id.slice(1), cat, active: true, host: `${id}.internal.example`, monitoringKey: null });
const configs = [config("plex", "stream"), config("sonarr", "automation"), config("radarr", "automation"), config("gatus", "monitor"), config("prometheus", "monitor")];
const check = (key: string, beats: number[]) => ({ key, name: key, beats });
const plex = (state: "up" | "down") => reads.gatusChecks.mockResolvedValue([check("plex", state === "up" ? [1, 1] : [0, 0])]);
const sonarr = (state: "up" | "down") => reads.gatusChecks.mockResolvedValue([check("sonarr", state === "up" ? [1, 1] : [0, 0])]);

beforeAll(async () => {
  await ensureDb();
  const person = { email: "x@example.test", createdAt: new Date(START) };
  await db.insert(schema.groups).values([{ name: "helpers" }, { name: "watchers" }]).onConflictDoNothing();
  await db.insert(schema.sectionPermissions).values({ groupName: "helpers", section: "system", level: "write" });
  await db.insert(schema.users).values([
    { ...person, id: "admin", name: "admin", role: "admin" },
    { ...person, id: "helper", name: "helper", email: "h@example.test", role: "user", groups: ["helpers"] },
    { ...person, id: "friend", name: "friend", email: "f@example.test", role: "user", groups: ["watchers"] },
  ]);
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
  minute = 0;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await db.delete(schema.backgroundState);
  await db.delete(schema.announcements);
  notify.mockReset().mockResolvedValue({ sent: 1, removed: 0, failed: 0, skipped: 0 });
  registry.getServiceConfigs.mockResolvedValue(configs);
  registry.getAllServiceSecrets.mockResolvedValue(new Map([["sonarr", "k"], ["radarr", "k"]]));
  registry.getDeploymentSetting.mockResolvedValue(null);
  plex("up");
  reads.arrDiskSpace.mockReset().mockResolvedValue([]);
  reads.prometheusDisks.mockReset().mockResolvedValue([]);
  reads.beszelMetrics.mockReset();
});
afterEach(() => vi.useRealTimers());
afterAll(() => rmSync(databaseUrl.replace("file:", ""), { force: true }));

it("registers the jobs", () => {
  expect(JOBS.map((j) => j.name)).toEqual(["services", "disks", "announcements", "requests", "replacements", "leaving", "slowdown", "dismissals"]);
});

describe("services", () => {
  beforeEach(async () => { await run(servicesJob); });

  it("says nothing about 4 minutes down", async () => {
    plex("down");
    await until(servicesJob, 5);
    plex("up");
    await until(servicesJob, 20);
    expect(notify).not.toHaveBeenCalled();
  });

  it("reports 6 minutes down and the recovery once each, also across a restart", async () => {
    plex("down");
    await until(servicesJob, 7);
    expect(titles()).toEqual(["Plex isn’t responding"]);
    expect(notify.mock.calls[0][0]).toMatchObject({ kind: "system", url: "/system" });
    // A restart: nothing but the database is left.
    vi.stubEnv("DATABASE_URL", databaseUrl);
    vi.resetModules();
    const { servicesJob: restarted } = await import("@/lib/background/services");
    await until(restarted, 20);
    expect(notify).toHaveBeenCalledTimes(1);
    plex("up");
    await until(restarted, 40);
    expect(titles()).toEqual(["Plex isn’t responding", "Plex works again"]);
  });

  it("does not send a message each time a service goes up and down", async () => {
    for (let i = 0; i < 6; i++) {
      plex("down");
      await until(servicesJob, minute + 7);
      plex("up");
      await until(servicesJob, minute + 2);
    }
    expect(titles()).toEqual(["Plex isn’t responding"]);
    for (let i = 0; i < 4; i++) {
      plex("up");
      await until(servicesJob, minute + 7);
      plex("down");
      await until(servicesJob, minute + 7);
    }
    expect(notify.mock.calls.length).toBeLessThanOrEqual(2 * Math.ceil((minute * MIN) / QUIET_MS));
  });

  it("changes nothing when monitoring can't be reached, returns nothing or knows nothing", async () => {
    plex("down");
    await until(servicesJob, 7);
    reads.gatusChecks.mockRejectedValue(new Error("unreachable"));
    await expect(run(servicesJob)).rejects.toThrow();
    for (const answer of [[], [check("plex", [])], [check("plex", [1, 0])], [check("other", [1, 1])]]) {
      reads.gatusChecks.mockResolvedValue(answer);
      await until(servicesJob, minute + 10);
    }
    expect(titles()).toEqual(["Plex isn’t responding"]);
  });

  it("is quiet during planned maintenance and reports what is still down afterwards", async () => {
    await db.insert(schema.announcements).values({
      text: "Work", startsAt: new Date(START), endsAt: new Date(START + 30 * MIN), maintenance: true, createdBy: "admin", createdAt: new Date(START),
    });
    plex("down");
    await until(servicesJob, 29);
    expect(notify).not.toHaveBeenCalled();
    await until(servicesJob, 31);
    expect(titles()).toEqual(["Plex isn’t responding"]);
  });

  it("picks each service's own readers when one run reports several", async () => {
    reads.gatusChecks.mockResolvedValue([check("plex", [0, 0]), check("sonarr", [0, 0])]);
    viewers.mockClear();
    await until(servicesJob, 7);
    // Once for the run, not once for each service.
    expect(viewers).toHaveBeenCalledTimes(1);
    expect(titles()).toEqual(["Plex isn’t responding", "Sonarr isn’t responding"]);
    expect([to(0), to(1)]).toEqual([["admin", "helper"], ["admin"]]);
  });

  it("names a service only to people who may see it", async () => {
    sonarr("down");
    await until(servicesJob, 7);
    expect(to()).toEqual(["admin"]);
    plex("down");
    await until(servicesJob, 14);
    expect(to(1)).toEqual(["admin", "helper"]);
  });

  it("tries again when sending could not start", async () => {
    notify.mockRejectedValueOnce(new Error("no database"));
    plex("down");
    await until(servicesJob, 9);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("forgets a service that was switched off", async () => {
    plex("down");
    await until(servicesJob, 7);
    registry.getServiceConfigs.mockResolvedValue(configs.filter((c) => c.id !== "plex"));
    await until(servicesJob, 8);
    registry.getServiceConfigs.mockResolvedValue(configs);
    plex("up");
    await until(servicesJob, 20);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("does nothing without monitoring", async () => {
    registry.getServiceConfigs.mockResolvedValue([config("plex", "stream")]);
    reads.gatusChecks.mockClear();
    await run(servicesJob);
    expect(reads.gatusChecks).not.toHaveBeenCalled();
  });

  it("only records at the first run", async () => {
    await db.delete(schema.backgroundState);
    plex("down");
    await until(servicesJob, 20);
    plex("up");
    await until(servicesJob, 40);
    expect(notify).not.toHaveBeenCalled();
    plex("down");
    await until(servicesJob, 50);
    expect(titles()).toEqual(["Plex isn’t responding"]);
  });
});

describe("disks", () => {
  const fs = (pct: number, mount = "/mnt/media", total = 1000) => ({ mount, totalBytes: total, usedBytes: (total * pct) / 100 });
  const host = (...disks: ReturnType<typeof fs>[]) => reads.prometheusDisks.mockResolvedValue(disks);
  const at = async (pct: number) => { host(fs(pct)); await run(disksJob); };

  it("keeps a limit until the disk dropped 2 points below it", () => {
    expect([diskLevel(0, 89), diskLevel(0, 90), diskLevel(0, 96), diskLevel(90, 89), diskLevel(90, 88)]).toEqual([0, 90, 95, 90, 0]);
    expect([diskLevel(95, 94), diskLevel(95, 93), diskLevel(95, 88)]).toEqual([95, 90, 0]);
  });

  it("reports 90% and 95% once each, and again only after the drop", async () => {
    await at(50);
    for (const pct of [90, 92, 89, 91]) await at(pct);
    expect(titles()).toEqual(["/mnt/media is 90% full"]);
    for (const pct of [95, 96, 94, 95]) await at(pct);
    expect(titles()).toEqual(["/mnt/media is 90% full", "/mnt/media is 95% full"]);
    await at(93);
    await at(95);
    expect(notify).toHaveBeenCalledTimes(3);
    await at(88);
    await at(90);
    expect(titles().at(-1)).toBe("/mnt/media is 90% full");
    expect(notify).toHaveBeenCalledTimes(4);
    expect(to()).toEqual(["admin", "helper"]);
  });

  it("only records what a source shows the first time", async () => {
    await at(97);
    await run(disksJob);
    expect(notify).not.toHaveBeenCalled();
  });

  it("does not take a missing disk, or the same disk under another path, for news", async () => {
    reads.arrDiskSpace.mockResolvedValue([{ path: "/media", label: "Media", totalBytes: 1000, freeBytes: 80 }]);
    await at(92);
    host();
    await run(disksJob);
    reads.prometheusDisks.mockRejectedValue(new Error("down"));
    await run(disksJob);
    reads.arrDiskSpace.mockRejectedValue(new Error("down"));
    await run(disksJob);
    reads.arrDiskSpace.mockResolvedValue([]);
    await at(92);
    expect(notify).not.toHaveBeenCalled();
  });

  it("rewrites a disk only when something worth keeping changed", async () => {
    const written = async () => (await db.select().from(schema.backgroundState)).find((r) => r.key === "disks:d:/mnt/media")!.value;
    await at(50);
    await at(50.4);
    expect(await written()).toMatchObject({ used: 500 });
    await at(51);
    expect(await written()).toMatchObject({ used: 510 });
  });

  it("knows a renamed disk by its size and fill", async () => {
    await at(92);
    host(fs(92, "/srv/media"));
    await run(disksJob);
    expect(notify).not.toHaveBeenCalled();
    expect(await db.select().from(schema.backgroundState)).toHaveLength(2);
  });

  it("works from Radarr and Sonarr alone, and does nothing without any source", async () => {
    registry.getServiceConfigs.mockResolvedValue(configs.filter((c) => c.id !== "prometheus"));
    reads.arrDiskSpace.mockResolvedValue([{ path: "/media", label: "Media", totalBytes: 1000, freeBytes: 500 }]);
    await run(disksJob);
    reads.arrDiskSpace.mockResolvedValue([{ path: "/media", label: "Media", totalBytes: 1000, freeBytes: 40 }]);
    await run(disksJob);
    expect(titles()).toEqual(["/media is 96% full"]);
    registry.getAllServiceSecrets.mockResolvedValue(new Map());
    await run(disksJob);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(reads.prometheusDisks).not.toHaveBeenCalled();
  });

  it("leaves a path that names a hidden service to those who may see it", async () => {
    host(fs(10, "/mnt/sonarr"));
    await run(disksJob);
    host(fs(91, "/mnt/sonarr"));
    await run(disksJob);
    expect(to()).toEqual(["admin"]);
  });

  it("reads Beszel when it is the chosen source", async () => {
    registry.getDeploymentSetting.mockResolvedValue("beszel");
    registry.getServiceConfigs.mockResolvedValue([...configs, config("beszel", "monitor")]);
    registry.getAllServiceSecrets.mockResolvedValue(new Map([["beszel", "k"]]));
    reads.beszelMetrics.mockResolvedValue({ filesystems: [fs(10, "/")] });
    await run(disksJob);
    reads.beszelMetrics.mockResolvedValue({ filesystems: [fs(95, "/")] });
    await run(disksJob);
    expect(titles()).toEqual(["/ is 95% full"]);
    expect(reads.prometheusDisks).not.toHaveBeenCalled();
  });

  it("tries again when sending could not start", async () => {
    await at(10);
    notify.mockRejectedValueOnce(new Error("no database"));
    await at(91);
    await at(91);
    await at(91);
    expect(notify).toHaveBeenCalledTimes(2);
  });
});

describe("announcements", () => {
  const add = async (over: Partial<typeof schema.announcements.$inferInsert> = {}) => {
    const [row] = await db.insert(schema.announcements).values({
      text: "Film night", startsAt: new Date(START), endsAt: new Date(START + 60 * MIN), maintenance: false, notify: true,
      createdBy: "admin", createdAt: new Date(START), ...over,
    }).returning();
    return row;
  };

  it("sends one to everyone, once, when it starts, and not again after a change", async () => {
    await run(announcementsJob);
    const row = await add({ startsAt: new Date(START + 10 * MIN) });
    await until(announcementsJob, 9);
    expect(notify).not.toHaveBeenCalled();
    await until(announcementsJob, 12);
    expect(notify).toHaveBeenCalledExactlyOnceWith({ userIds: expect.any(Array), kind: "announcements", title: "Announcement", body: "Film night", url: "/" });
    expect(to()).toEqual(["admin", "friend", "helper"]);
    await db.update(schema.announcements).set({ text: "Changed" });
    await until(announcementsJob, 15);
    expect(notify).toHaveBeenCalledTimes(1);
    await db.delete(schema.announcements);
    await until(announcementsJob, 16);
    expect(await db.select().from(schema.backgroundState)).not.toEqual(expect.arrayContaining([expect.objectContaining({ key: `announcements:sent:${row.id}` })]));
  });

  it("does not send what was running at the first run, what didn't ask, or what is over", async () => {
    await add();
    await until(announcementsJob, 3);
    await add({ notify: false });
    await add({ startsAt: new Date(START - 60 * MIN), endsAt: new Date(START - MIN) });
    await until(announcementsJob, 6);
    expect(notify).not.toHaveBeenCalled();
  });

  it("calls maintenance a planned break, and tries again when sending could not start", async () => {
    await run(announcementsJob);
    await add({ maintenance: true });
    notify.mockRejectedValueOnce(new Error("no database"));
    await until(announcementsJob, 3);
    expect(titles()).toEqual(["Planned break", "Planned break"]);
  });
});
