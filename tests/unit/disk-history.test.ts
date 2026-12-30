// The job `disks` recording `disk_history`, and the lines read back from it, against a real database.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { rmSync } from "node:fs";

const databaseUrl = vi.hoisted(() => {
  const url = `file:${process.env.TMPDIR ?? "/tmp"}/aerie-disk-history-${process.pid}-${Date.now()}.db`;
  process.env.DATABASE_URL = url;
  // server.setup.ts already loaded lib/env: without this the address above is never read.
  vi.resetModules();
  return url;
});
const reads = vi.hoisted(() => ({ prometheusDisks: vi.fn() }));
vi.mock("@/lib/integrations/clients/arr", () => ({ arrDiskSpace: vi.fn(async () => []) }));
vi.mock("@/lib/integrations/clients/monitoring", () => ({ beszelMetrics: vi.fn(), prometheusDisks: reads.prometheusDisks }));
vi.mock("@/lib/integrations/registry", async (original) => ({
  ...(await original<object>()),
  getServiceConfigs: async () => [{ id: "prometheus", name: "Prometheus", active: true, host: "p.internal.example" }],
  getAllServiceSecrets: async () => new Map(),
  getDeploymentSetting: async () => null,
}));
vi.mock("@/lib/notifications/send", () => ({ notify: vi.fn() }));

import { disksJob, HISTORY_DAYS } from "@/lib/background/disks";
import { NO_LEVELS } from "@/lib/auth/sections";
import { diskForecasts, utcDay } from "@/lib/data/diskForecast";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";

const DAY = 86_400_000;
const START = Date.parse("2026-10-15T10:00:00Z");
const run = () => disksJob.run(new AbortController().signal);
const host = (used: number, mount = "/mnt/media", total = 1000) => reads.prometheusDisks.mockResolvedValue([{ mount, usedBytes: used, totalBytes: total }]);
const rows = async () => (await db.select().from(schema.diskHistory)).sort((a, b) => a.day.localeCompare(b.day));

beforeAll(async () => {
  await ensureDb();
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
  await db.delete(schema.diskHistory);
  await db.delete(schema.backgroundState);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
// Not forced: a database that never reached this file fails here.
afterAll(() => rmSync(databaseUrl.replace("file:", "")));

describe("disk history", () => {
  it("records each disk once a day, also after a restart", async () => {
    host(500);
    await run();
    host(510);
    vi.setSystemTime(START + 60_000);
    await run();
    // A restart keeps nothing in memory; only the database says what was written.
    vi.stubEnv("DATABASE_URL", databaseUrl);
    vi.resetModules();
    const restarted = await import("@/lib/background/disks");
    await restarted.disksJob.run(new AbortController().signal);
    expect(await rows()).toEqual([{ disk: "/mnt/media", day: "2026-10-15", usedBytes: 500, totalBytes: 1000 }]);
    vi.setSystemTime(START + DAY);
    await run();
    expect((await rows()).map((r) => r.usedBytes)).toEqual([500, 510]);
  });

  it("keeps the last 180 days", async () => {
    const old = (ago: number) => ({ disk: "/gone", day: utcDay(START - ago * DAY), usedBytes: 1, totalBytes: 10 });
    await db.insert(schema.diskHistory).values([old(HISTORY_DAYS - 1), old(HISTORY_DAYS), old(400)]);
    host(500);
    await run();
    expect((await rows()).map((r) => r.day)).toEqual([utcDay(START - (HISTORY_DAYS - 1) * DAY), utcDay(START)]);
  });

  it("keeps the first name of a disk that another name is seen for", async () => {
    host(500);
    await run();
    host(500, "/srv/media");
    vi.setSystemTime(START + DAY);
    await run();
    expect((await rows()).map((r) => r.disk)).toEqual(["/mnt/media", "/mnt/media"]);
  });

  it("words the forecast for each name of the disk, and nothing for another size", async () => {
    for (let i = 0; i < 20; i++) {
      vi.setSystemTime(START + i * DAY);
      host(800 + i * 2);
      await run();
    }
    const now = Date.now();
    const disk = { name: "/mnt/media", usedBytes: 838, totalBytes: 1000 };
    const text = "Full in about 3 months at the current pace";
    expect(await diskForecasts([disk, { ...disk, name: "/other" }], now)).toEqual([{ name: "/mnt/media", text }]);
    host(838, "/srv/media");
    await run();
    expect(await diskForecasts([{ ...disk, name: "/srv/media" }], now)).toEqual([{ name: "/srv/media", text }]);
    expect(await diskForecasts([{ ...disk, totalBytes: 2000 }], now)).toEqual([]);
    expect(await diskForecasts([{ ...disk, usedBytes: 1000 }], now)).toEqual([]);
    expect(await diskForecasts([], now)).toEqual([]);
  });
});

describe("who gets the line", () => {
  it("leaves out a disk that names a service the person may not see", async () => {
    const { scrubForMember } = await import("@/lib/data/scrub");
    const { emptySnapshot } = await import("../snapshotFixture");
    const line = (name: string) => ({ name, text: "Full in about a day at the current pace" });
    const snapshot = emptySnapshot({ services: [{ id: "sonarr", name: "Sonarr", cat: "automation", host: "s.internal.example", beats: [] }] as never, diskForecasts: [line("/mnt/media"), line("/mnt/sonarr")] });
    const who = { id: "helper", role: "user" as const, levels: { ...NO_LEVELS, system: "write" as const } };
    expect(scrubForMember(snapshot, who, () => false).diskForecasts).toEqual([line("/mnt/media")]);
  });
});

describe("when the history can't be written", () => {
  it("still follows the disks", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const insert = db.insert.bind(db);
    const spy = vi.spyOn(db, "insert").mockImplementation(((table: typeof schema.diskHistory) => {
      if (table === schema.diskHistory) throw new Error("disk is read-only");
      return insert(table);
    }) as typeof db.insert);
    host(500);
    await run();
    expect(warn).toHaveBeenCalledWith('[background] "disks": no history written: disk is read-only');
    expect(await db.select().from(schema.backgroundState)).not.toHaveLength(0);
    spy.mockRestore();
    warn.mockRestore();
  });
});
