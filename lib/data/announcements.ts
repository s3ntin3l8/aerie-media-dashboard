// ============================================================
// AERIE — read announcements, and what each person has hidden (server-only)
// Reads degrade to nothing; `createdBy` never leaves this module.
// ============================================================
import "server-only";
import { asc, eq, gt, isNull, or } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import type { Announcement } from "@/lib/announcements";

type Row = typeof schema.announcements.$inferSelect;

const isCurrent = (row: Row, now: Date) => row.startsAt <= now && (!row.endsAt || now < row.endsAt);

/** Current and still to come, by start. Empty when the database can't be read. */
async function openRows(now: Date): Promise<Row[]> {
  try {
    await ensureDb();
    const t = schema.announcements;
    return await db
      .select()
      .from(t)
      .where(or(isNull(t.endsAt), gt(t.endsAt, now)))
      .orderBy(asc(t.startsAt), asc(t.id));
  } catch (e) {
    console.warn(`[announcements] not readable: ${e instanceof Error ? e.message : String(e)}`);
    return [];
  }
}

async function hiddenIds(userId: string): Promise<number[]> {
  try {
    const [row] = await db
      .select({ hidden: schema.preferences.hiddenAnnouncements })
      .from(schema.preferences)
      .where(eq(schema.preferences.userId, userId))
      .limit(1);
    const ids: unknown = JSON.parse(row?.hidden ?? "[]");
    return Array.isArray(ids) ? ids.filter((id): id is number => Number.isInteger(id)) : [];
  } catch {
    return [];
  }
}

/** What `userId` is sent. `planned` adds the ones still to come (for `system` write). */
export async function listAnnouncements(userId: string, planned: boolean): Promise<Announcement[]> {
  const now = new Date();
  const rows = (await openRows(now)).filter((row) => planned || isCurrent(row, now));
  if (rows.length === 0) return [];
  const hidden = new Set(await hiddenIds(userId));
  return rows.map((row) => ({
    id: row.id,
    text: row.text,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt?.toISOString() ?? null,
    maintenance: row.maintenance,
    current: isCurrent(row, now),
    hidden: hidden.has(row.id),
  }));
}

/** For the simple status: what is showing now, and until when maintenance lasts (the latest end). */
export async function currentAnnouncements(): Promise<{ notices: { id: number; text: string }[]; maintenanceUntil: string | null }> {
  const now = new Date();
  const rows = (await openRows(now)).filter((row) => isCurrent(row, now));
  const ends = rows.flatMap((row) => (row.maintenance && row.endsAt ? [row.endsAt.getTime()] : []));
  return {
    notices: rows.map(({ id, text }) => ({ id, text })),
    maintenanceUntil: ends.length > 0 ? new Date(Math.max(...ends)).toISOString() : null,
  };
}

/** Remember that `userId` hid `id`. Ids of announcements that are gone are dropped, so the list doesn't grow. */
export async function saveHidden(userId: string, id: number): Promise<boolean> {
  await ensureDb();
  const existing = new Set((await db.select({ id: schema.announcements.id }).from(schema.announcements)).map((row) => row.id));
  if (!existing.has(id)) return false;
  const hidden = JSON.stringify([...new Set([...(await hiddenIds(userId)).filter((old) => existing.has(old)), id])]);
  await db
    .insert(schema.preferences)
    .values({ userId, hiddenAnnouncements: hidden })
    .onConflictDoUpdate({ target: schema.preferences.userId, set: { hiddenAnnouncements: hidden } });
  return true;
}
