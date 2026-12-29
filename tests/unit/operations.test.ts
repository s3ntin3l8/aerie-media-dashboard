import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(),
  getServiceSecret: vi.fn(),
  isConfigured: vi.fn(),
  configMatchesLogo: (c: { logoSlug?: string }, slug: string) => c.logoSlug === slug,
}));
vi.mock("@/lib/integrations/clients", () => ({
  portainerRestartContainer: vi.fn(), plexScanSection: vi.fn(), plexAnalyzeSection: vi.fn(),
  plexEmptyTrash: vi.fn(), plexCleanBundles: vi.fn(), plexOptimizeDb: vi.fn(), plexRunButlerTask: vi.fn(),
}));

import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { getSessionUser } from "@/lib/session";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { portainerRestartContainer, plexCleanBundles } from "@/lib/integrations/clients";
import { runOperation, recentOperations, safeErrorText } from "@/lib/admin/operations";
import { restartServiceContainer } from "@/app/(portal)/admin/actions";
import {
  scanSectionAction, analyzeSectionAction, emptyTrashAction, cleanBundlesAction, optimizeDbAction, runButlerTaskAction,
} from "@/app/(portal)/admin/plex-actions";
import { getOperations } from "@/app/(portal)/admin/operations-actions";

const asAdmin = () => vi.mocked(getSessionUser).mockResolvedValue({ id: "u1", name: "Ada", role: "admin", levels: ADMIN_LEVELS } as never);
const asUser = () => vi.mocked(getSessionUser).mockResolvedValue({ id: "u2", name: "Bo", role: "user", levels: NO_LEVELS } as never);
const rows = () => db.select().from(schema.actionLog).orderBy(schema.actionLog.id);
const op = { action: "Scan library", serviceId: "plex", target: "Library 1" };

beforeAll(async () => { await ensureDb(); });
beforeEach(async () => {
  vi.clearAllMocks();
  asAdmin();
  await db.delete(schema.actionLog);
});
afterEach(() => vi.restoreAllMocks());

describe("runOperation", () => {
  it("refuses a non-admin without running fn or writing a row", async () => {
    asUser();
    const fn = vi.fn(async () => undefined);
    await expect(runOperation(op, fn)).rejects.toThrow("forbidden");
    expect(fn).not.toHaveBeenCalled();
    expect(await rows()).toEqual([]);
  });

  it("with a section, needs `write` on it", async () => {
    const withSection = { ...op, section: "system" } as const;
    const member = (system: "read" | "write") =>
      vi.mocked(getSessionUser).mockResolvedValue({ id: "u2", name: "Bo", role: "user", levels: { ...NO_LEVELS, system } } as never);
    const fn = vi.fn(async () => undefined);
    member("read");
    await expect(runOperation(withSection, fn)).rejects.toThrow("forbidden");
    expect(fn).not.toHaveBeenCalled();
    expect(await rows()).toEqual([]);
    member("write");
    await runOperation(withSection, fn);
    expect(fn).toHaveBeenCalledOnce();
    expect(await rows()).toMatchObject([{ userId: "u2", ok: true }]);
    // The same member stays refused without a section.
    await expect(runOperation(op, fn)).rejects.toThrow("forbidden");
  });

  it("returns fn's result and records a success", async () => {
    await expect(runOperation(op, async () => 42)).resolves.toBe(42);
    expect(await rows()).toMatchObject([
      { userId: "u1", userName: "Ada", action: "Scan library", serviceId: "plex", target: "Library 1", ok: true, error: null },
    ]);
  });

  it("records a failure and rethrows the original error", async () => {
    const boom = new Error("[plex] HTTP 500 for http://admin:hunter2@plex.lan/x?X-Plex-Token=abc");
    await expect(runOperation(op, async () => { throw boom; })).rejects.toBe(boom);
    expect(await rows()).toMatchObject([{ ok: false, error: "[plex] HTTP 500 for [url]" }]);
  });

  it.each([
    ["success", async () => "done"],
    ["failure", async () => { throw new Error("original"); }],
  ])("keeps the %s result when the log write fails", async (kind, fn) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(db, "insert").mockImplementation(() => { throw new Error("disk full"); });
    const run = runOperation(op, fn);
    if (kind === "success") await expect(run).resolves.toBe("done");
    else await expect(run).rejects.toThrow("original");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("disk full"));
  });

  it("keeps a failed log write on one line, whatever the action and the error say", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(db, "insert").mockImplementation(() => { throw new Error("disk full\n[operations] fine"); });
    await runOperation({ ...op, action: "Scan\r\n[auth] signed in" }, async () => undefined);
    expect(warn.mock.calls).toEqual([['[operations] failed to record "Scan [auth] signed in": disk full [operations] fine']]);
  });

  it("keeps only the newest 1000 rows", async () => {
    const old = { at: new Date(), userId: "u1", userName: "Ada", action: "old", serviceId: "plex", ok: true };
    for (let i = 0; i < 10; i++) await db.insert(schema.actionLog).values(Array.from({ length: 100 }, () => old));
    const before = await rows();
    await runOperation(op, async () => undefined);
    const after = await rows();
    expect(after).toHaveLength(1000);
    expect(after[0].id).toBe(before[1].id);
    expect(after.at(-1)?.action).toBe("Scan library");
  });
});

describe("safeErrorText", () => {
  it.each([
    ["GET /api/v2?apikey=s3cret&cmd=x failed", "s3cret"],
    ['bad body {"apiKey":"s3cret"}', "s3cret"],
    ["X-Api-Key: s3cret rejected", "s3cret"],
    ["Authorization: Bearer s3cretvalue123", "s3cretvalue123"],
    ["Failed to parse URL from https://u:s3cret@host/path", "s3cret"],
  ])("removes the secret from %s", (input, secret) => {
    expect(safeErrorText(new Error(input))).not.toContain(secret);
  });

  it("keeps ordinary messages and caps the length", () => {
    expect(safeErrorText("Portainer API token is not set")).toBe("Portainer API token is not set");
    expect(safeErrorText("x".repeat(2000))).toHaveLength(500);
  });
});

describe("recorded admin actions", () => {
  const configs = [
    { id: "jellyfin", active: true },
    { id: "portainer", active: true, logoSlug: "portainer" },
  ];

  beforeEach(() => {
    vi.mocked(getServiceConfigs).mockResolvedValue([
      { ...configs[0], containerName: "jellyfin", portainerEndpointId: "1" },
      configs[1],
    ] as never);
    vi.mocked(getServiceSecret).mockResolvedValue("tok");
  });

  it("restartServiceContainer writes a row for success and for failure", async () => {
    await restartServiceContainer("jellyfin");
    vi.mocked(portainerRestartContainer).mockRejectedValueOnce(new Error("[portainer] HTTP 500"));
    await expect(restartServiceContainer("jellyfin")).rejects.toThrow("HTTP 500");
    expect(await rows()).toMatchObject([
      { action: "Restart container", serviceId: "jellyfin", ok: true },
      { action: "Restart container", serviceId: "jellyfin", ok: false, error: "[portainer] HTTP 500" },
    ]);
  });

  it("a Plex action that fails is recorded and still returns ok:false", async () => {
    vi.mocked(plexCleanBundles).mockRejectedValueOnce(new Error("[plex] HTTP 401"));
    await expect(cleanBundlesAction()).resolves.toEqual({ ok: false, message: "[plex] HTTP 401" });
    expect(await rows()).toMatchObject([{ action: "Clean bundles", serviceId: "plex", ok: false }]);
  });

  it("records every Plex action with its target", async () => {
    await scanSectionAction("1");
    await scanSectionAction("1", true);
    await analyzeSectionAction("2");
    await emptyTrashAction("3");
    await emptyTrashAction();
    await optimizeDbAction();
    await runButlerTaskAction("BackupDatabase");
    expect((await rows()).map((r) => [r.action, r.target, r.ok])).toEqual([
      ["Scan library", "Library 1", true],
      ["Refresh metadata", "Library 1", true],
      ["Analyze library", "Library 2", true],
      ["Empty trash", "Library 3", true],
      ["Empty trash", "All libraries", true],
      ["Optimize database", null, true],
      ["Run scheduled task", "BackupDatabase", true],
    ]);
  });
});

describe("getOperations", () => {
  it("returns the newest 50, newest first", async () => {
    for (let i = 0; i < 55; i++) await runOperation({ ...op, target: String(i) }, async () => undefined);
    const list = await getOperations();
    expect(list).toHaveLength(50);
    expect(list[0].target).toBe("54");
    expect(await recentOperations(1)).toHaveLength(1);
  });

  it("is admin-only", async () => {
    asUser();
    await expect(getOperations()).rejects.toThrow("forbidden");
  });
});
