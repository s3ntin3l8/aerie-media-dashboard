// ============================================================
// AERIE — read and write who dismissed which problem (server-only)
// The list is one JSON column, so a change is written only if the column
// still holds what was read, and tried again otherwise: two browser tabs
// and the background job can't overwrite each other.
// ============================================================
import "server-only";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { atLeast } from "@/lib/auth/sections";
import type { ServiceCheck } from "@/lib/auth/serviceAccess";
import { hiddenServices } from "@/lib/data/redact";
import type { Viewer } from "@/lib/data/scrub";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import { MAX_DISMISSALS, parseDismissals, type Dismissal, type DismissalInput } from "@/lib/dismissals";
import type { Service } from "@/lib/types";

const t = schema.preferences;
const TRIES = 20;

async function stored(userId: string): Promise<string | null> {
  const [row] = await db.select({ raw: t.dismissedProblems }).from(t).where(eq(t.userId, userId)).limit(1);
  return row?.raw ?? null;
}

async function change(userId: string, next: (list: Dismissal[]) => Dismissal[]): Promise<Dismissal[]> {
  for (let i = 0; i < TRIES; i++) {
    const raw = await stored(userId);
    const before = parseDismissals(raw);
    const after = next(before);
    if (JSON.stringify(after) === JSON.stringify(before)) return before;
    const written = await db
      .update(t)
      .set({ dismissedProblems: JSON.stringify(after) })
      .where(and(eq(t.userId, userId), raw === null ? isNull(t.dismissedProblems) : eq(t.dismissedProblems, raw)))
      .returning({ userId: t.userId });
    if (written.length > 0) return after;
  }
  throw new Error("the list kept changing");
}

/** Remember it, in place of an earlier one for the same problem. Returns the new list. */
export async function saveDismissal(userId: string, input: DismissalInput): Promise<Dismissal[]> {
  await ensureDb();
  await db.insert(t).values({ userId }).onConflictDoNothing();
  const entry: Dismissal = { ...input, at: new Date().toISOString() };
  return change(userId, (list) => [...list.filter((d) => d.key !== entry.key), entry].slice(-MAX_DISMISSALS));
}

export async function removeDismissal(userId: string, key: string): Promise<Dismissal[]> {
  await ensureDb();
  return change(userId, (list) => list.filter((d) => d.key !== key));
}

/** For the background job: everyone who has any. Throws when the database can't be read. */
export async function allDismissals(): Promise<{ userId: string; list: Dismissal[] }[]> {
  await ensureDb();
  const rows = await db.select({ userId: t.userId, raw: t.dismissedProblems }).from(t).where(isNotNull(t.dismissedProblems));
  return rows.map(({ userId, raw }) => ({ userId, list: parseDismissals(raw) })).filter(({ list }) => list.length > 0);
}

/** Drop `over` (problem keys), but not what was dismissed after `before` (ISO time). */
export async function forgetDismissals(userId: string, over: ReadonlySet<string>, before: string): Promise<void> {
  await change(userId, (list) => list.filter((d) => !over.has(d.key) || d.at > before));
}

/**
 * What a person is sent: their own, with `system` write only, and nothing that names a service
 * that is hidden from them by now. Undefined: not for them, or not readable right now.
 */
export async function dismissalsFor(who: Viewer, services: Service[], sees: ServiceCheck): Promise<Dismissal[] | undefined> {
  if (!atLeast(who.levels, "system", "write")) return undefined;
  try {
    await ensureDb();
    const list = parseDismissals(await stored(who.id));
    if (who.role === "admin") return list;
    const hidden = hiddenServices(services, sees);
    return list.filter((d) => !hidden.mentions(d.key) && !hidden.mentions(d.title));
  } catch (e) {
    console.warn(`[dismissals] not readable: ${e instanceof Error ? e.message : String(e)}`);
    return undefined;
  }
}
