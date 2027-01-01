// Which problems a dismissal hides, and the list in a real database.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));

import { eq } from "drizzle-orm";
import { dismissProblem, restoreProblem } from "@/app/(portal)/system/actions";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { allDismissals, dismissalsFor, forgetDismissals, saveDismissal } from "@/lib/data/dismissals";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import { checkDismissal, MAX_DISMISSALS, MAX_KEY, parseDismissals, splitDismissed, type Dismissal } from "@/lib/dismissals";
import { getSessionUser } from "@/lib/session";
import { systemProblems, systemSummary, type SystemInput } from "@/lib/systemProblems";
import type { HealthIssue } from "@/lib/types";

const NOW = Date.parse("2026-10-15T10:00:00Z");
const find = (over: Partial<SystemInput>) => systemProblems({ services: [], disks: [], arrHealth: [], ...over });
const disk = (pct: number) => ({ name: "/data", usedBytes: pct, totalBytes: 100 });
const put = (p: { key: string; tone: "bad" | "warn"; line: string }, at = new Date(NOW).toISOString()): Dismissal => ({ key: p.key, tone: p.tone, title: p.line, at });

describe("what a dismissal hides", () => {
  const slow: HealthIssue = { svc: "sonarr", type: "warning", source: "IndexerCheck", message: "Indexer slow" };
  const update: HealthIssue = { svc: "sonarr", type: "warning", source: "UpdateCheck", message: "New update" };

  it("keeps the right warning hidden when two swap places", () => {
    const stored = [put(find({ arrHealth: [slow, update] }).find((p) => p.text === "New update")!)];
    for (const arrHealth of [[slow, update], [update, slow], [{ ...slow, svc: "radarr" }, slow, update]]) {
      const { problems, dismissed } = splitDismissed(find({ arrHealth }), stored);
      expect(problems.map((p) => p.text)).not.toContain("New update");
      expect(problems).toHaveLength(arrHealth.length - 1);
      expect(dismissed.map((d) => d.title)).toEqual(["Sonarr: New update"]);
    }
  });

  it("makes one card of two identical warnings, the worse of them, and keeps different sources apart", () => {
    expect(find({ arrHealth: [slow, { ...slow }] })).toHaveLength(1);
    expect(find({ arrHealth: [slow, { ...slow, type: "error" }, slow] })).toMatchObject([{ tone: "bad" }]);
    expect(find({ arrHealth: [slow, { ...slow, source: "Other" }] })).toHaveLength(2);
  });

  it("has a short enough key for a very long message, different for another one", () => {
    const long = "x".repeat(MAX_KEY * 2);
    // The same start and the same length.
    const [a, b] = find({ arrHealth: [{ ...slow, message: `${long}z` }, { ...slow, message: `${long}y` }] });
    expect(a.key).not.toBe(b.key);
    expect(checkDismissal({ key: a.key, tone: a.tone, title: a.line })).not.toBeNull();
  });

  it("shows a disk dismissed at 93% again at 95%, and leaves it out of the dismissed ones then", () => {
    const stored = [put(find({ disks: [disk(93)] })[0])];
    expect(splitDismissed(find({ disks: [disk(94)] }), stored)).toMatchObject({ problems: [], dismissed: [{ title: "/data is 93% full" }] });
    expect(splitDismissed(find({ disks: [disk(95)] }), stored)).toMatchObject({ problems: [{ tone: "bad" }], dismissed: [] });
    // Dismissed when it was critical: less than that stays hidden.
    expect(splitDismissed(find({ disks: [disk(92)] }), [put(find({ disks: [disk(96)] })[0])]).problems).toEqual([]);
  });

  it("leaves the headline of a system without problems, and lists the newest first", () => {
    const all = find({ disks: [disk(93)], arrHealth: [slow] });
    const { problems, dismissed } = splitDismissed(all, [put(all[0], "2026-10-02T10:00:00Z"), put(all[1], "2026-10-09T10:00:00Z")]);
    expect(systemSummary(problems, [{ beats: [1] } as never]).headline).toBe("Everything works.");
    expect(dismissed.map((d) => d.key)).toEqual([all[1].key, all[0].key]);
  });
});

describe("checked input and stored text", () => {
  const good = { key: "disk:/data", tone: "warn", title: " /data is\n93% full " };

  it("takes only a problem's key, a known tone and a title", () => {
    expect(checkDismissal({ ...good, at: "x", extra: 1 })).toEqual({ key: "disk:/data", tone: "warn", title: "/data is 93% full" });
    expect(checkDismissal({ ...good, title: "x".repeat(5000) })!.title).toHaveLength(300);
    for (const bad of [null, {}, { ...good, key: "other:x" }, { ...good, key: "disk:" }, { ...good, key: 5 }, { ...good, key: `disk:${"x".repeat(MAX_KEY)}` }, { ...good, tone: "ok" }, { ...good, title: "  " }, { ...good, title: 1 }]) {
      expect(checkDismissal(bad)).toBeNull();
    }
  });

  it("reads null, broken text and broken entries as nothing", () => {
    const entry = { key: "disk:/data", tone: "warn", title: "t", at: "2026-10-15T10:00:00Z" };
    for (const raw of [null, undefined, "{", "5", "{}"]) expect(parseDismissals(raw)).toEqual([]);
    expect(parseDismissals(JSON.stringify([entry, null, { key: "disk:/x" }]))).toEqual([entry]);
  });
});

describe("the stored list", () => {
  const as = (id: string, system: SectionLevels["system"] = "write") =>
    vi.mocked(getSessionUser).mockResolvedValue({ id, name: id, role: "user", groups: [], levels: { ...NO_LEVELS, system } } as never);
  const input = (n: number | string, tone: "bad" | "warn" = "warn") => ({ key: `disk:/${n}`, tone, title: `/${n} is full` });
  const listOf = async (id: string) =>
    parseDismissals((await db.select().from(schema.preferences).where(eq(schema.preferences.userId, id)))[0]?.dismissedProblems);

  beforeAll(async () => {
    await ensureDb();
    for (const id of ["ada", "bo"]) await db.insert(schema.users).values({ id, name: id, email: `${id}@example.test`, createdAt: new Date(NOW) });
  });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    await db.delete(schema.preferences);
    as("ada");
  });
  afterEach(() => vi.useRealTimers());

  it("starts from a row of before the migration, whose column is null, and keeps its other values", async () => {
    await db.insert(schema.preferences).values({ userId: "ada", favorites: '["plex"]' });
    expect(await dismissalsFor((await getSessionUser()) as never, [], () => true)).toEqual([]);
    expect(await allDismissals()).toEqual([]);
    await dismissProblem(input("a"));
    const [row] = await db.select().from(schema.preferences);
    expect(row).toMatchObject({ userId: "ada", favorites: '["plex"]' });
    expect(parseDismissals(row.dismissedProblems)).toEqual([{ ...input("a"), at: "2026-10-15T10:00:00.000Z" }]);
  });

  it("belongs to one person, and can be taken back", async () => {
    await dismissProblem(input("a"));
    as("bo");
    await dismissProblem(input("b"));
    await restoreProblem("disk:/a");
    expect((await listOf("ada")).map((d) => d.key)).toEqual(["disk:/a"]);
    as("ada");
    await restoreProblem("disk:/a");
    expect(await listOf("ada")).toEqual([]);
    expect(await listOf("bo")).toHaveLength(1);
  });

  it("keeps every one of several saved at the same moment", async () => {
    await Promise.all(Array.from({ length: 8 }, (_, i) => dismissProblem(input(i))));
    expect((await listOf("ada")).map((d) => d.key).sort()).toEqual(Array.from({ length: 8 }, (_, i) => `disk:/${i}`));
  });

  it("replaces the entry of the same problem and keeps the newest 200", async () => {
    await dismissProblem(input("a"));
    await dismissProblem(input("a", "bad"));
    expect(await listOf("ada")).toMatchObject([{ tone: "bad" }]);
    const full = Array.from({ length: MAX_DISMISSALS }, (_, i) => ({ ...input(i), at: "2026-10-01T10:00:00Z" }));
    await db.update(schema.preferences).set({ dismissedProblems: JSON.stringify(full) });
    await saveDismissal("ada", input("new"));
    const keys = (await listOf("ada")).map((d) => d.key);
    expect(keys).toHaveLength(MAX_DISMISSALS);
    expect(keys).not.toContain("disk:/0");
    expect(keys.at(-1)).toBe("disk:/new");
  });

  it("does not forget what was dismissed again after the job looked", async () => {
    await dismissProblem(input("a"));
    await forgetDismissals("ada", new Set(["disk:/a"]), new Date(NOW - 1).toISOString());
    expect(await listOf("ada")).toHaveLength(1);
    await forgetDismissals("ada", new Set(["disk:/a"]), new Date(NOW).toISOString());
    expect(await listOf("ada")).toEqual([]);
  });

  it("refuses `system` read, a guest and bad input, and stores nothing", async () => {
    as("ada", "read");
    await expect(dismissProblem(input("a"))).rejects.toThrow("forbidden");
    await expect(restoreProblem("disk:/a")).rejects.toThrow("forbidden");
    as("anon");
    await expect(dismissProblem(input("a"))).rejects.toThrow("forbidden");
    as("ada");
    await expect(dismissProblem({ ...input("a"), key: "x" })).rejects.toThrow("invalid");
    await expect(restoreProblem(5 as never)).rejects.toThrow("invalid");
    expect(await db.select().from(schema.preferences)).toEqual([]);
  });

  it("sends nothing rather than an empty list when it can't be read", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const select = vi.spyOn(db, "select").mockImplementation(() => { throw new Error("locked"); });
    expect(await dismissalsFor((await getSessionUser()) as never, [], () => true)).toBeUndefined();
    select.mockRestore();
  });
});
