// ============================================================
// AERIE — who follows which series (server-only)
// Aerie's own data, by the person's id and the series' TVDB id.
// ============================================================
import "server-only";
import { and, eq } from "drizzle-orm";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";

const table = schema.seriesFollows;

export interface Follow {
  userId: string;
  tvdbId: number;
  /** When they started to follow, in ms. */
  since: number;
}

const toFollow = (r: typeof table.$inferSelect): Follow => ({ userId: r.userId, tvdbId: r.tvdbId, since: r.createdAt.getTime() });

export async function allFollows(): Promise<Follow[]> {
  await ensureDb();
  return (await db.select().from(table)).map(toFollow);
}

export async function followsOf(userId: string): Promise<Follow[]> {
  await ensureDb();
  return (await db.select().from(table).where(eq(table.userId, userId))).map(toFollow);
}

export async function isFollowing(userId: string, tvdbId: number): Promise<boolean> {
  await ensureDb();
  const rows = await db.select().from(table).where(and(eq(table.userId, userId), eq(table.tvdbId, tvdbId)));
  return rows.length > 0;
}

/** Following again keeps the day it started. */
export async function addFollow(userId: string, tvdbId: number): Promise<void> {
  await ensureDb();
  await db.insert(table).values({ userId, tvdbId, createdAt: new Date() }).onConflictDoNothing();
}

export async function removeFollow(userId: string, tvdbId: number): Promise<void> {
  await ensureDb();
  await db.delete(table).where(and(eq(table.userId, userId), eq(table.tvdbId, tvdbId)));
}

export async function removeFollowsOfUser(userId: string): Promise<void> {
  await ensureDb();
  await db.delete(table).where(eq(table.userId, userId));
}

export async function removeFollowsOfSeries(tvdbId: number): Promise<void> {
  await ensureDb();
  await db.delete(table).where(eq(table.tvdbId, tvdbId));
}
