// ============================================================
// AERIE — titles marked as leaving soon (server-only)
// A title is on the list while its row is unexpired, it is still
// in Radarr or Sonarr with files, and nothing is known to have
// played it since. Nothing is ever removed from here.
// Callers check the levels; marking checks `library` write too.
// ============================================================
import "server-only";
import { and, eq, gt, lte, sql } from "drizzle-orm";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { logText } from "@/lib/logText";
import { keptKey } from "@/lib/media/keptTitles";
import { on } from "@/lib/media/largeFiles";
import { LIBRARY_KINDS, type LibraryKind } from "@/lib/media/libraryTypes";
import { KEEP_LIMIT, KEEP_MONTHS, LEAVING_DAYS, type LeavingItem } from "@/lib/media/leavingTypes";
import { externalId, posterOf, readList, SERVICE_OF, sizeOf, type ArrTitle } from "@/lib/media/arrTitles";
import { lastCachedPlay } from "@/lib/media/watchHistory";

const table = schema.leavingTitles;
const kept = schema.keptTitles;

export type LeavingRow = typeof table.$inferSelect;
type Ref = { kind: LibraryKind; externalId: number };

const same = (ref: Ref) => and(eq(table.kind, ref.kind), eq(table.externalId, ref.externalId));
/** The database keeps whole seconds. */
const seconds = (ms: number) => new Date(Math.floor(ms / 1000) * 1000);

/** Every row, expired ones too: those are "Nobody asked to keep it". */
export async function markedRows(): Promise<LeavingRow[]> {
  await ensureDb();
  return db.select().from(table);
}

/**
 * The library's records of these rows, by title. A service that can't be read gives nothing for
 * its kind, and its name is in `unread`.
 */
export async function recordsOf(rows: readonly LeavingRow[]): Promise<{ found: Map<string, ArrTitle>; unread: Set<LibraryKind> }> {
  const found = new Map<string, ArrTitle>();
  const unread = new Set<LibraryKind>();
  if (!rows.length) return { found, unread };
  const configs = await getServiceConfigs();
  await Promise.all(
    LIBRARY_KINDS.filter((kind) => rows.some((r) => r.kind === kind)).map(async (kind) => {
      try {
        if (!(await on(configs, SERVICE_OF[kind]))) return void unread.add(kind);
        const wanted = new Set(rows.filter((r) => r.kind === kind).map((r) => r.externalId));
        for (const record of await readList(kind)) {
          const id = externalId(kind, record);
          if (id && wanted.has(id)) found.set(keptKey(kind, id), record);
        }
      } catch (e) {
        unread.add(kind);
        console.warn(`[leaving] ${kind}: ${logText(e)}`);
      }
    }),
  );
  return { found, unread };
}

/** The list as it is now, soonest first. Covers are real service addresses: the caller makes them neutral. */
export async function readLeaving(now: number = Date.now()): Promise<(LeavingItem & { markedBy: string; markedAt: Date })[]> {
  await ensureDb();
  const rows = await db.select().from(table).where(gt(table.until, new Date(now)));
  const { found } = await recordsOf(rows);
  return rows
    .flatMap((row) => {
      const record = found.get(keptKey(row.kind, row.externalId));
      // Not known to be in the library: not shown.
      if (!record || sizeOf(row.kind, record) <= 0) return [];
      // What the job hasn't got to yet, as far as it is already known.
      const played = lastCachedPlay({ kind: row.kind, title: record.title ?? "", year: record.year });
      if (played !== null && played > row.markedAt.getTime()) return [];
      return [
        {
          kind: row.kind,
          externalId: row.externalId,
          tmdbId: record.tmdbId,
          title: record.title ?? row.title,
          year: record.year || undefined,
          poster: posterOf(row.kind, record),
          until: row.until.toISOString(),
          markedBy: row.markedBy,
          markedAt: row.markedAt,
        },
      ];
    })
    .sort((a, b) => a.until.localeCompare(b.until) || a.title.localeCompare(b.title));
}

/** Put a title on the list. False when it is on it already, or someone protects it. */
export async function addLeaving(ref: Ref, title: string, userId: string, now: number = Date.now()): Promise<boolean> {
  await ensureDb();
  const at = seconds(now);
  const until = new Date(at.getTime() + LEAVING_DAYS * 86_400_000);
  const stamp = (d: Date) => Math.floor(d.getTime() / 1000);
  // One statement: a protection written at the same moment wins.
  const result = await db.run(sql`
    INSERT INTO leaving_titles (kind, external_id, title, marked_by, marked_at, until)
    SELECT ${ref.kind}, ${ref.externalId}, ${title}, ${userId}, ${stamp(at)}, ${stamp(until)}
    WHERE NOT EXISTS (SELECT 1 FROM kept_titles WHERE kind = ${ref.kind} AND external_id = ${ref.externalId} AND until > ${stamp(at)})
    ON CONFLICT (kind, external_id) DO UPDATE SET
      title = excluded.title, marked_by = excluded.marked_by, marked_at = excluded.marked_at, until = excluded.until
    WHERE leaving_titles.until <= ${stamp(at)}
  `);
  return result.rowsAffected > 0;
}

/** Take a title off the list; the row that was there, to say what it was or to put it back. */
export async function takeLeaving(ref: Ref): Promise<LeavingRow | undefined> {
  await ensureDb();
  const [row] = await db.delete(table).where(same(ref)).returning();
  return row;
}

export async function putBack(row: LeavingRow): Promise<void> {
  await db.insert(table).values(row).onConflictDoNothing();
}

/** How many more titles this person can protect. */
export async function keepLeft(userId: string, now: number = Date.now()): Promise<number> {
  await ensureDb();
  const rows = await db.select().from(kept).where(and(eq(kept.userId, userId), gt(kept.until, new Date(now))));
  return Math.max(0, KEEP_LIMIT - rows.length);
}

export type Kept = { ok: true; until: Date; left: number } | { ok: false; why: "limit" | "not-listed" };

/**
 * Protect a title for this person, only while it is marked and they are below the limit, and take it
 * off the list. One transaction: two people, or two clicks, can neither pass the limit nor take over
 * a protection that holds.
 */
export async function keepFor(userId: string, ref: Ref, now: number = Date.now()): Promise<Kept> {
  await ensureDb();
  const at = seconds(now);
  const end = new Date(at);
  end.setUTCMonth(end.getUTCMonth() + KEEP_MONTHS);
  const stamp = (d: Date) => Math.floor(d.getTime() / 1000);
  const mine = sql`EXISTS (SELECT 1 FROM kept_titles WHERE kind = ${ref.kind} AND external_id = ${ref.externalId} AND user_id = ${userId} AND kept_at = ${stamp(at)})`;
  await db.batch([
    db.run(sql`
      INSERT INTO kept_titles (kind, external_id, title, user_id, kept_at, until)
      SELECT kind, external_id, title, ${userId}, ${stamp(at)}, ${stamp(end)} FROM leaving_titles
      WHERE kind = ${ref.kind} AND external_id = ${ref.externalId} AND until > ${stamp(at)}
        AND (SELECT count(*) FROM kept_titles WHERE user_id = ${userId} AND until > ${stamp(at)}) < ${KEEP_LIMIT}
      ON CONFLICT (kind, external_id) DO UPDATE SET
        title = excluded.title, user_id = excluded.user_id, kept_at = excluded.kept_at, until = excluded.until
      WHERE kept_titles.until <= ${stamp(at)}
    `),
    db.delete(table).where(and(same(ref), mine)),
  ]);
  const [row] = await db.select().from(kept).where(and(eq(kept.kind, ref.kind), eq(kept.externalId, ref.externalId)));
  const left = await keepLeft(userId, now);
  if (row && row.userId === userId && row.until.getTime() > now) return { ok: true, until: row.until, left };
  return { ok: false, why: left === 0 ? "limit" : "not-listed" };
}

/** Off the list only if it is still this marking. */
export async function takeMarking(row: LeavingRow): Promise<void> {
  await db.delete(table).where(and(same(row), lte(table.markedAt, row.markedAt)));
}
