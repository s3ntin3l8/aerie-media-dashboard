// ============================================================
// AERIE — log of operations that change other services (server-only)
// Every admin acts on an upstream through one shared API key, so the
// upstream can't tell who did what. Aerie records it here instead.
// ============================================================
import "server-only";
import { desc, eq, lt, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import type { Section } from "@/lib/auth/sections";
import { logText } from "@/lib/logText";
import type { AppUser } from "@/lib/types";

const KEEP_ROWS = 1000;
const MAX_ERROR_LENGTH = 500;

export interface Operation {
  action: string;
  serviceId: string;
  target?: string;
  /** Also open to anyone with `write` on this section; without it the operation is admin-only. */
  section?: Section;
  /** The level `section` asks for; `write` without it. */
  level?: "read";
}

export type OperationEntry = typeof schema.actionLog.$inferSelect;

/** Strip URLs (they can carry credentials or keys) and key-like values from an error. */
export function safeErrorText(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  return raw
    .replace(/[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi, "[url]")
    .replace(/\?[^\s"'<>]*=[^\s"'<>]*/g, "?[redacted]")
    .replace(/\b(bearer|basic)\s+[a-z0-9._~+/=-]{8,}/gi, "$1 [redacted]")
    .replace(/((?:api[_-]?key|token|password|secret)["']?\s*[=:]\s*["']?)[^\s"'&,;}]+/gi, "$1[redacted]")
    .slice(0, MAX_ERROR_LENGTH);
}

async function record(user: Pick<AppUser, "id" | "name">, op: Operation, error: string | null): Promise<void> {
  try {
    await ensureDb();
    await db.insert(schema.actionLog).values({
      at: new Date(),
      userId: user.id,
      userName: user.name,
      action: op.action,
      serviceId: op.serviceId,
      target: op.target ?? null,
      ok: error === null,
      error,
    });
    // Drop everything older than the newest KEEP_ROWS. With fewer rows the subquery
    // yields NULL and nothing matches.
    await db
      .delete(schema.actionLog)
      .where(lt(schema.actionLog.id, sql`(select id from action_log order by id desc limit 1 offset ${KEEP_ROWS - 1})`));
  } catch (e) {
    console.warn(`[operations] failed to record "${logText(op.action)}": ${logText(safeErrorText(e))}`);
  }
}

async function recorded<T>(user: Pick<AppUser, "id" | "name">, op: Operation, fn: () => Promise<T>): Promise<T> {
  let result: T;
  try {
    result = await fn();
  } catch (e) {
    await record(user, op, safeErrorText(e));
    throw e;
  }
  await record(user, op, null);
  return result;
}

/** Run an operation and record who did it and how it went. Rethrows fn's error. */
export async function runOperation<T>(op: Operation, fn: () => Promise<T>): Promise<T> {
  // Loaded here, so that the background jobs, which record too, don't pull in Auth.js.
  const user = op.section
    ? await (await import("@/lib/auth/permissions")).requireSection(op.section, op.level ?? "write")
    : await (await import("@/lib/auth/requireAdmin")).requireAdmin();
  return recorded(user, op, fn);
}

/**
 * For background work a person started: recorded under them, without a session and without a
 * permission check. Never call this from a server action or a route.
 */
export async function runOperationFor<T>(userId: string, op: Operation, fn: () => Promise<T>): Promise<T> {
  let name = userId;
  try {
    await ensureDb();
    const [row] = await db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, userId));
    name = row?.name ?? userId;
  } catch (e) {
    console.warn(`[operations] user not read: ${logText(safeErrorText(e))}`);
  }
  return recorded({ id: userId, name }, op, fn);
}

/** The newest entries, newest first. */
export async function recentOperations(limit = 50): Promise<OperationEntry[]> {
  await ensureDb();
  return db.select().from(schema.actionLog).orderBy(desc(schema.actionLog.id)).limit(limit);
}
