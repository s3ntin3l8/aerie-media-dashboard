import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/auth";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { getSessionUser } from "@/lib/session";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { MAX_ANNOUNCEMENT, checkAnnouncement, formatWhen, type AnnouncementInput } from "@/lib/announcements";
import { currentAnnouncements, listAnnouncements } from "@/lib/data/announcements";
import { createAnnouncement, endAnnouncement, hideAnnouncement, updateAnnouncement } from "@/app/(portal)/announcements/actions";
import { GET } from "@/app/api/announcements/route";

const NOW = new Date("2026-10-15T10:00:00Z");
const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000).toISOString();
const input = (over: Partial<AnnouncementInput> = {}): AnnouncementInput => ({
  text: "Short break tonight", startsAt: null, endsAt: at(2), maintenance: false, ...over,
});

const as = (id: string, system: SectionLevels["system"], role = "user") => {
  vi.mocked(auth).mockResolvedValue({ user: { id } } as never);
  vi.mocked(getSessionUser).mockResolvedValue({
    id, name: id, role, levels: role === "admin" ? ADMIN_LEVELS : { ...NO_LEVELS, system },
  } as never);
};
const manager = () => as("manager", "write");
const rows = () => db.select().from(schema.announcements);
const log = () => db.select().from(schema.actionLog);
const hiddenOf = async (userId: string) =>
  (await db.select().from(schema.preferences).where(eq(schema.preferences.userId, userId)))[0]?.hiddenAnnouncements;

beforeAll(async () => {
  await ensureDb();
  for (const id of ["manager", "friend"]) {
    await db.insert(schema.users).values({ id, name: id, email: `${id}@example.test`, createdAt: NOW }).onConflictDoNothing();
  }
});
beforeEach(async () => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  await db.delete(schema.announcements);
  await db.delete(schema.preferences);
  await db.delete(schema.actionLog);
  manager();
});
afterEach(() => vi.useRealTimers());

describe("checkAnnouncement", () => {
  const error = (over: Partial<AnnouncementInput>) => {
    const result = checkAnnouncement(input(over), NOW);
    return "error" in result ? result.error : null;
  };

  it("trims the text and takes now for a missing start", () => {
    expect(checkAnnouncement(input({ text: "  Hi\r\nthere  " }), NOW)).toMatchObject({ text: "Hi\nthere", startsAt: NOW });
  });

  it("refuses an empty, too long or missing text, counting an emoji as one", () => {
    expect(error({ text: "   " })).toBe("Write a message.");
    expect(error({ text: 5 as never })).toBe("Write a message.");
    expect(error({ text: "x".repeat(MAX_ANNOUNCEMENT + 1) })).toBe("Keep it to 280 characters.");
    expect(error({ text: "🎬".repeat(MAX_ANNOUNCEMENT) })).toBeNull();
  });

  it("refuses bad dates, an end before the start, one already over and a non-boolean", () => {
    expect(error({ startsAt: "soon" })).toBe("Choose when it starts.");
    expect(error({ endsAt: "" })).toBe("Choose when it ends.");
    expect(error({ startsAt: at(3), endsAt: at(2) })).toBe("The end must be after the start.");
    expect(error({ startsAt: at(-3), endsAt: at(-1) })).toBe("That end is already over.");
    expect(error({ maintenance: "yes" as never })).toBe("Say whether this is planned maintenance.");
  });

  it("refuses an end that is over once cut to whole seconds", () => {
    const half = new Date(NOW.getTime() + 500);
    const result = checkAnnouncement(input({ startsAt: at(-1), endsAt: new Date(NOW.getTime() + 900).toISOString() }), half);
    expect(result).toEqual({ error: "That end is already over." });
  });

  it("lets a message stay until removed, but not maintenance", () => {
    expect(error({ endsAt: null })).toBeNull();
    expect(error({ endsAt: null, maintenance: true })).toBe("Planned maintenance needs an end time.");
  });
});

describe("formatWhen", () => {
  it("writes the day only when it isn't today", () => {
    const local = (day: number, hour: number) => new Date(2026, 9, day, hour, 0).toISOString();
    const now = new Date(2026, 9, 15, 10, 0);
    expect(formatWhen(local(15, 22), now)).toBe("22:00");
    expect(formatWhen(local(16, 2), now)).toBe("tomorrow, 02:00");
    expect(formatWhen(local(23, 2), now)).toBe("Fri 23 Oct, 02:00");
  });
});

describe("creating, changing and ending", () => {
  it("keeps whether people are notified", async () => {
    await createAnnouncement(input({ notify: true }));
    const [row] = await rows();
    expect(row.notify).toBe(true);
    expect((await listAnnouncements("manager", true))[0].notify).toBe(true);
    await updateAnnouncement(row.id, input());
    expect((await rows())[0].notify).toBe(false);
  });

  it.each(["none", "read"] as const)("is refused with system %s, and nothing is written", async (level) => {
    await createAnnouncement(input());
    const [{ id }] = await rows();
    await db.delete(schema.actionLog);
    as("friend", level);
    await expect(createAnnouncement(input())).rejects.toThrow("forbidden");
    await expect(updateAnnouncement(id, input({ text: "changed" }))).rejects.toThrow("forbidden");
    await expect(endAnnouncement(id)).rejects.toThrow("forbidden");
    expect((await rows()).map((r) => r.text)).toEqual(["Short break tonight"]);
    expect(await log()).toEqual([]);
  });

  it("stores who wrote it and logs a shortened message", async () => {
    const text = `Line one\n${"y".repeat(270)}`;
    expect(await createAnnouncement(input({ text }))).toEqual({ ok: true });
    expect((await rows())[0]).toMatchObject({ text, createdBy: "manager", maintenance: false });
    const [entry] = await log();
    expect(entry).toMatchObject({ action: "Tell everyone", serviceId: "Aerie", ok: true });
    expect(entry.target).toHaveLength(80);
    expect(entry.target).toMatch(/^Line one y+…$/);
  });

  it("answers with the reason for a bad value", async () => {
    expect(await createAnnouncement(input({ endsAt: null, maintenance: true }))).toEqual({
      ok: false, message: "Planned maintenance needs an end time.",
    });
    expect(await rows()).toEqual([]);
  });

  it("keeps the start of a showing one, and won't make an endless one maintenance", async () => {
    await createAnnouncement(input({ endsAt: null }));
    const [before] = await rows();
    vi.setSystemTime(new Date(at(1)));
    expect(await updateAnnouncement(before.id, input({ endsAt: null, maintenance: true }))).toEqual({
      ok: false, message: "Planned maintenance needs an end time.",
    });
    expect(await updateAnnouncement(before.id, input({ text: "Longer", endsAt: at(5), maintenance: true }))).toEqual({ ok: true });
    expect((await rows())[0]).toMatchObject({ text: "Longer", maintenance: true, startsAt: before.startsAt });
  });

  it("ends one, and says when it is already gone", async () => {
    await createAnnouncement(input());
    const [{ id }] = await rows();
    expect(await endAnnouncement(id)).toEqual({ ok: true });
    expect(await rows()).toEqual([]);
    const gone = { ok: false, message: "That announcement is already gone." };
    expect(await endAnnouncement(id)).toEqual(gone);
    expect(await updateAnnouncement(1.5, input())).toEqual(gone);
  });
});

describe("reading", () => {
  it("is current from the start until the end, and planned ones are only for system write", async () => {
    await createAnnouncement(input({ startsAt: at(1), endsAt: at(2), maintenance: true }));
    expect(await listAnnouncements("friend", false)).toEqual([]);
    expect(await listAnnouncements("manager", true)).toMatchObject([{ current: false }]);
    expect(await currentAnnouncements()).toEqual({ notices: [], maintenanceUntil: null });

    vi.setSystemTime(new Date(at(1)));
    expect(await listAnnouncements("friend", false)).toMatchObject([{ current: true, maintenance: true }]);
    expect((await currentAnnouncements()).maintenanceUntil).toBe(at(2));

    vi.setSystemTime(new Date(at(2)));
    expect(await listAnnouncements("manager", true)).toEqual([]);
    expect(await currentAnnouncements()).toEqual({ notices: [], maintenanceUntil: null });
  });

  it("takes the latest end of overlapping maintenance, and no end from a message", async () => {
    await createAnnouncement(input({ endsAt: at(3), maintenance: true }));
    await createAnnouncement(input({ endsAt: at(1), maintenance: true }));
    await createAnnouncement(input({ endsAt: at(9) }));
    const found = await currentAnnouncements();
    expect(found.notices).toHaveLength(3);
    expect(found.maintenanceUntil).toBe(at(3));
  });

  it("sends each level what it may see, never who wrote it, not cached", async () => {
    await createAnnouncement(input());
    await createAnnouncement(input({ startsAt: at(3), endsAt: at(4) }));
    const get = async () => {
      const res = await GET(new Request("http://aerie.example/api"));
      expect(res.headers.get("Cache-Control")).toContain("no-store");
      return res.json();
    };
    expect(await get()).toHaveLength(2);
    for (const level of ["none", "read"] as const) {
      as("friend", level);
      const items = await get();
      expect(items).toHaveLength(1);
      expect(Object.keys(items[0]).sort()).toEqual(["current", "endsAt", "hidden", "id", "maintenance", "notify", "startsAt", "text"]);
    }
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await GET(new Request("http://aerie.example/api"))).status).toBe(401);
  });
});

describe("hiding", () => {
  it("is per person, only for ids that exist, and forgets the ones that are gone", async () => {
    await createAnnouncement(input());
    await createAnnouncement(input({ text: "Second" }));
    const [first, second] = (await rows()).map((r) => r.id);
    as("friend", "read");
    expect(await hideAnnouncement(first)).toEqual({ ok: true });
    expect((await listAnnouncements("friend", false)).map((a) => a.hidden)).toEqual([true, false]);
    expect((await listAnnouncements("manager", false)).map((a) => a.hidden)).toEqual([false, false]);
    // Hidden or not, the simple status shows it.
    expect((await currentAnnouncements()).notices).toHaveLength(2);

    expect(await hideAnnouncement(99_999)).toMatchObject({ ok: false });
    manager();
    await endAnnouncement(first);
    as("friend", "read");
    await hideAnnouncement(second);
    expect(await hiddenOf("friend")).toBe(JSON.stringify([second]));

    // One that ran out is forgotten too, though its row stays.
    manager();
    await createAnnouncement(input({ text: "Third", endsAt: at(5) }));
    const third = (await rows()).find((r) => r.text === "Third")!.id;
    as("friend", "read");
    vi.setSystemTime(new Date(at(3)));
    expect(await hideAnnouncement(third)).toEqual({ ok: true });
    expect(await hiddenOf("friend")).toBe(JSON.stringify([third]));
  });

  it("refuses a guest and reports a failed write", async () => {
    await createAnnouncement(input());
    const [{ id }] = await rows();
    as("anon", "none");
    expect(await hideAnnouncement(id)).toMatchObject({ ok: false });
    as("nobody-without-a-row", "none");
    expect(await hideAnnouncement(id)).toEqual({ ok: false, message: "That didn't work. Try again." });
  });
});
