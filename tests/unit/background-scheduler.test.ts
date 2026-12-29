// The scheduler, the job state and the start guard.
import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const jobs = vi.hoisted(() => ({ JOBS: [] as { name: string; run: (s: AbortSignal) => Promise<void> }[] }));
vi.mock("@/lib/background/jobs", () => jobs);

import { createScheduler, INTERVAL_MS, TIMEOUT_MS } from "@/lib/background/scheduler";
import { jobState } from "@/lib/background/state";
import { startBackground } from "@/lib/background/start";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { env } from "@/lib/env";
import { register } from "@/instrumentation";

beforeAll(async () => { await ensureDb(); });
beforeEach(async () => {
  await db.delete(schema.backgroundState);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("createScheduler", () => {
  it("runs at once and every minute, and a failing job doesn't stop the others", async () => {
    vi.useFakeTimers();
    const bad = vi.fn().mockRejectedValue(new Error("boom"));
    const good = vi.fn().mockResolvedValue(undefined);
    const scheduler = createScheduler([{ name: "bad", run: bad }, { name: "good", run: good }]);
    scheduler.start();
    scheduler.start();
    await vi.advanceTimersByTimeAsync(2 * INTERVAL_MS);
    expect(bad).toHaveBeenCalledTimes(3);
    expect(good).toHaveBeenCalledTimes(3);
    scheduler.stop();
    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    expect(good).toHaveBeenCalledTimes(3);
  });

  it("never overlaps a hung job, and a late result writes and sends nothing", async () => {
    vi.useFakeTimers();
    const send = vi.fn();
    let finish = () => {};
    let signal: AbortSignal | undefined;
    let outcome: unknown;
    const run = vi.fn(async (s: AbortSignal) => {
      signal = s;
      await new Promise<void>((resolve) => (finish = resolve));
      outcome = await jobState("slow", s).once("late", true, send).catch((e) => e);
    });
    const scheduler = createScheduler([{ name: "slow", run }]);
    scheduler.start();
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);
    expect(signal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(5 * INTERVAL_MS);
    expect(run).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
    finish();
    await vi.waitFor(() => expect(outcome).toBeInstanceOf(Error));
    expect(send).not.toHaveBeenCalled();
    expect(await db.select().from(schema.backgroundState)).toEqual([]);
    scheduler.tick();
    expect(run).toHaveBeenCalledTimes(2);
    scheduler.stop();
    finish();
  });
});

describe("jobState", () => {
  it("keeps each job to its own keys and never touches the notification keys", async () => {
    await db.insert(schema.backgroundState).values({ key: "notifications:vapid", value: "secret", updatedAt: new Date() });
    const a = jobState("services");
    await a.set("s:one", { n: 1 });
    await a.set("s:one", { n: 2 });
    await a.set("init", true);
    await jobState("disks").set("s:two", 1);
    expect([...(await a.entries("s:"))]).toEqual([["s:one", { n: 2 }]]);
    await a.delete("s:one");
    expect(await a.get("s:one")).toBeUndefined();
    expect(() => jobState("notifications")).toThrow();
    expect(() => jobState("a:b")).toThrow();
  });

  it("refuses to delete after the time is up", async () => {
    await expect(jobState("x", AbortSignal.abort()).delete("k")).rejects.toThrow();
  });

  it("takes the record back when sending throws", async () => {
    const state = jobState("x");
    const fail = () => Promise.reject(new Error("no database"));
    await expect(state.once("new", 1, fail)).rejects.toThrow("no database");
    expect(await state.get("new")).toBeUndefined();
    await state.set("old", 1);
    await expect(state.once("old", 2, fail)).rejects.toThrow();
    expect(await state.get("old")).toBe(1);
  });

  it("sends nothing when the record can't be written", async () => {
    const send = vi.fn();
    vi.spyOn(db, "insert").mockImplementation(() => { throw new Error("disk full"); });
    await expect(jobState("x").once("k", 1, send)).rejects.toThrow("disk full");
    expect(send).not.toHaveBeenCalled();
  });
});

describe("startBackground", () => {
  const run = vi.fn().mockResolvedValue(undefined);
  beforeAll(() => { jobs.JOBS.push({ name: "probe", run }); });
  const production = () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PHASE", "phase-production-server");
    Object.assign(env, { pushOff: false });
  };

  it("does not start in tests, during a build or where nothing is sent", async () => {
    await startBackground();
    production();
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    await startBackground();
    production();
    Object.assign(env, { pushOff: true });
    await startBackground();
    Object.assign(env, { pushOff: false });
    expect(run).not.toHaveBeenCalled();
  });

  it("starts once per process, from the Node.js runtime only", async () => {
    production();
    vi.stubEnv("NEXT_RUNTIME", "edge");
    await register();
    expect(run).not.toHaveBeenCalled();
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.useFakeTimers({ toFake: ["setInterval"] });
    await register();
    await register();
    expect(run).toHaveBeenCalledTimes(1);
    vi.clearAllTimers();
  });
});
