// ============================================================
// AERIE — replacements in the database (server-only)
// Rows, what they are about, and the locks that keep two changes of
// one row, or two starts, apart. One process, as the scheduler.
// ============================================================
import "server-only";
import { and, desc, eq, gt, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import type { ReplacementRow } from "@/lib/db/schema";
import type { MonitorTarget } from "@/lib/media/monitorTypes";

export type Row = ReplacementRow;
export type NewRow = typeof schema.replacements.$inferInsert;

/** At most this many at a time. */
export const MAX_RUNNING = 5;

const table = schema.replacements;

export const isRunning = (row: Pick<Row, "state">) => row.state === "downloading" || row.state === "importing";

export const targetOf = (row: Pick<Row, "kind" | "externalId" | "season" | "episodes">): MonitorTarget =>
  row.kind === "movie"
    ? { kind: "movie", tmdbId: row.externalId }
    : { kind: "series", tvdbId: row.externalId, season: row.season!, ...(row.episodes ? { episodes: row.episodes } : {}) };

type About = Pick<Row, "kind" | "externalId" | "season" | "episodes">;

/** The same movie, or the same season of the same series. */
export const sameTitle = (a: About, b: About) => a.kind === b.kind && a.externalId === b.externalId && a.season === b.season;

/** The same, and at least one episode in common. */
export const overlaps = (a: About, b: About) =>
  sameTitle(a, b) && (!a.episodes || !b.episodes || a.episodes.some((e) => b.episodes!.includes(e)));

/** Sonarr's ids of the episodes the old files hold; empty for a movie. */
export const episodeIdsOf = (row: Pick<Row, "oldFiles">) => [...new Set(row.oldFiles.flatMap((f) => f.episodeIds))];

export async function addRow(row: NewRow): Promise<Row> {
  await ensureDb();
  const [added] = await db.insert(table).values(row).returning();
  return added;
}

export async function getRow(id: number): Promise<Row | undefined> {
  await ensureDb();
  const [row] = await db.select().from(table).where(eq(table.id, id));
  return row;
}

/** Newest first. */
export async function allRows(): Promise<Row[]> {
  await ensureDb();
  return db.select().from(table).orderBy(desc(table.id));
}

export async function rowsOfTitle(kind: Row["kind"], externalId: number): Promise<Row[]> {
  await ensureDb();
  return db.select().from(table).where(and(eq(table.kind, kind), eq(table.externalId, externalId))).orderBy(desc(table.id));
}

export async function runningRows(): Promise<Row[]> {
  await ensureDb();
  return db.select().from(table).where(inArray(table.state, ["downloading", "importing"]));
}

/** Failed ones whose monitoring still has to be put back: for them `keep` stays true until it is. */
export async function unrestoredRows(): Promise<Row[]> {
  await ensureDb();
  return db.select().from(table).where(and(eq(table.state, "failed"), eq(table.keep, true)));
}

/** Looked for this long: moving a file into the recycle bin can take a moment. */
const SEARCH_MS = 5 * 60_000;

/** A finished one with an old file that is in the recycle bin, but wasn't found there yet. */
export const binSearchWaits = (row: Row) =>
  (row.state === "done" || row.state === "attention") &&
  row.recycleBin === true &&
  Boolean(row.newFiles?.length) &&
  row.oldFiles.some((f) => !f.binPath && !f.binGone) &&
  Date.now() - (row.finishedAt?.getTime() ?? 0) < SEARCH_MS;

export async function unsearchedRows(): Promise<Row[]> {
  await ensureDb();
  const finished = await db.select().from(table).where(gt(table.finishedAt, new Date(Date.now() - SEARCH_MS)));
  return finished.filter(binSearchWaits);
}

/** A finished one whose new episodes still have to be turned off. */
export const broughtWaits = (row: Row) => row.keep && (row.state === "done" || row.state === "attention") && Boolean(row.monitoredBefore.broughtPending);

export async function pendingRows(): Promise<Row[]> {
  await ensureDb();
  const finished = await db.select().from(table).where(and(inArray(table.state, ["done", "attention"]), eq(table.keep, true)));
  return finished.filter(broughtWaits);
}

/** Changes the row, and `row` with it. */
export async function patchRow(row: Row, patch: Partial<NewRow>): Promise<Row> {
  const values = { updatedAt: new Date(), ...patch };
  await db.update(table).set(values).where(eq(table.id, row.id));
  return Object.assign(row, values);
}

// ── Locks ───────────────────────────────────────────────────
// Next loads server actions, route handlers and the background job as separate modules.
const shared = globalThis as typeof globalThis & {
  __aerieReplacements?: { starting: Promise<unknown>; busy: Set<number> };
};
const locks = (shared.__aerieReplacements ??= { starting: Promise.resolve(), busy: new Set<number>() });

/** One start (or retry) at a time, so two can't both pass the limit. */
export function withStartLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = locks.starting.then(fn, fn);
  locks.starting = run.catch(() => {});
  return run;
}

/** Work on one row. Undefined, and nothing done, when someone else is at it. */
export async function withRow<T>(id: number, fn: () => Promise<T>): Promise<T | undefined> {
  if (locks.busy.has(id)) return undefined;
  locks.busy.add(id);
  try {
    return await fn();
  } finally {
    locks.busy.delete(id);
  }
}
