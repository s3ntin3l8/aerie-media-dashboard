// ============================================================
// AERIE — a person's devices for notifications (server-only)
// Every read and write is limited to the given person. A device's
// endpoint and keys never leave the server.
// ============================================================
import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, ne, notInArray, sql } from "drizzle-orm";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import { checkEndpoint, EndpointError } from "@/lib/notifications/endpoint";
import { isNotificationKind, mayGetKind, NOTIFICATION_KINDS, type NotificationKind } from "@/lib/notifications/kinds";
import type { SectionLevels } from "@/lib/auth/sections";

export const MAX_DEVICES = 20;
const table = schema.pushDevices;

export interface Device {
  id: string;
  name: string;
  kinds: NotificationKind[];
  createdAt: number;
  lastOkAt: number | null;
  /** The device asking. */
  current: boolean;
}

export async function listDevices(userId: string, endpoint?: string | null): Promise<Device[]> {
  await ensureDb();
  const rows = await db.select().from(table).where(eq(table.userId, userId)).orderBy(asc(table.createdAt), asc(table.id));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    kinds: r.kinds,
    createdAt: r.createdAt.getTime(),
    lastOkAt: r.lastOkAt?.getTime() ?? null,
    current: r.endpoint === endpoint,
  }));
}

const isKey = (value: unknown, bytes: number) => typeof value === "string" && /^[A-Za-z0-9_+/-]+=*$/.test(value) && Buffer.from(value, "base64url").length === bytes;

export function allowedKinds(levels: Readonly<SectionLevels>): NotificationKind[] {
  return NOTIFICATION_KINDS.filter((k) => mayGetKind(levels, k));
}

/**
 * Saves the browser's subscription for this person. One that belongs to someone else moves here, so
 * a former user's messages stop. A new device starts with every kind the person may get.
 */
export async function saveDevice(
  userId: string,
  levels: Readonly<SectionLevels>,
  input: { endpoint: unknown; keys: unknown; name: unknown },
): Promise<void> {
  const keys = (input.keys ?? {}) as Record<string, unknown>;
  if (!isKey(keys.p256dh, 65) || !isKey(keys.auth, 16)) throw new EndpointError("the keys are not valid");
  await checkEndpoint(input.endpoint);
  const endpoint = input.endpoint as string;
  const name = (typeof input.name === "string" ? input.name.replace(/\p{Cc}+/gu, " ").trim().slice(0, 60) : "") || "Device";
  await ensureDb();
  await db
    .insert(table)
    .values({ id: randomUUID(), userId, endpoint, keys: { p256dh: keys.p256dh as string, auth: keys.auth as string }, name, kinds: allowedKinds(levels), createdAt: new Date() })
    .onConflictDoUpdate({
      target: table.endpoint,
      // The right-hand sides see the row as it was: same person keeps id, choices and dates.
      set: {
        id: sql`case when ${table.userId} = excluded.user_id then ${table.id} else excluded.id end`,
        kinds: sql`case when ${table.userId} = excluded.user_id then ${table.kinds} else excluded.kinds end`,
        createdAt: sql`case when ${table.userId} = excluded.user_id then ${table.createdAt} else excluded.created_at end`,
        lastOkAt: sql`case when ${table.userId} = excluded.user_id then ${table.lastOkAt} else null end`,
        userId: sql`excluded.user_id`,
        keys: sql`excluded.keys`,
        name: sql`excluded.name`,
      },
    });
  // Keep this one and the newest of the others.
  const others = and(eq(table.userId, userId), ne(table.endpoint, endpoint));
  const newest = db.select({ id: table.id }).from(table).where(others).orderBy(desc(table.createdAt), desc(sql`rowid`)).limit(MAX_DEVICES - 1);
  await db.delete(table).where(and(others, notInArray(table.id, newest)));
}

/** False when this person has no such device. */
export async function removeDevice(userId: string, id: string): Promise<boolean> {
  await ensureDb();
  const gone = await db.delete(table).where(and(eq(table.userId, userId), eq(table.id, id))).returning({ id: table.id });
  return gone.length > 0;
}

export async function removeByEndpoint(userId: string, endpoint: string): Promise<void> {
  await ensureDb();
  await db.delete(table).where(and(eq(table.userId, userId), eq(table.endpoint, endpoint)));
}

/**
 * Forgets this browser's subscription when it belongs to someone else (their session ran out
 * without signing out). True when it did. Only that browser knows its endpoint.
 */
export async function releaseForeign(userId: string, endpoint: string): Promise<boolean> {
  await ensureDb();
  const gone = await db.delete(table).where(and(ne(table.userId, userId), eq(table.endpoint, endpoint))).returning({ id: table.id });
  return gone.length > 0;
}

/** Keeps only kinds this person may have. False when they have no such device. */
export async function setDeviceKinds(userId: string, levels: Readonly<SectionLevels>, id: string, kinds: unknown): Promise<boolean> {
  const allowed = allowedKinds(levels);
  const chosen = Array.isArray(kinds) ? allowed.filter((k) => kinds.filter(isNotificationKind).includes(k)) : [];
  await ensureDb();
  const changed = await db.update(table).set({ kinds: chosen }).where(and(eq(table.userId, userId), eq(table.id, id))).returning({ id: table.id });
  return changed.length > 0;
}

/**
 * Turns one kind on for this person's device with this endpoint. False when they have no such
 * device or may not have the kind.
 */
export async function addDeviceKind(userId: string, levels: Readonly<SectionLevels>, endpoint: string, kind: NotificationKind): Promise<boolean> {
  if (!mayGetKind(levels, kind)) return false;
  await ensureDb();
  const own = and(eq(table.userId, userId), eq(table.endpoint, endpoint));
  const [row] = await db.select().from(table).where(own);
  if (!row) return false;
  if (!row.kinds.includes(kind)) await db.update(table).set({ kinds: [...row.kinds, kind] }).where(own);
  return true;
}
