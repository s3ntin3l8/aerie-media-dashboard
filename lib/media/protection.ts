// ============================================================
// AERIE — a title someone protects, at its removal (server-only)
// Removing it needs a confirmation of exactly this protection: who
// and until when. The token stands for both, so the browser never
// gets a person's id, which can be an e-mail address.
// ============================================================
import "server-only";
import { createHash } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import { logText } from "@/lib/logText";
import type { LibraryKind } from "@/lib/media/libraryTypes";
import { notify } from "@/lib/notifications/send";

const table = schema.keptTitles;

export interface Protection {
  kind: LibraryKind;
  externalId: number;
  title: string;
  userId: string;
  /** A display name, never an address. */
  name: string;
  until: Date;
  token: string;
}

/** Throws when it can't be read: then the title may not be removed. */
export async function protectionOf(kind: LibraryKind, externalId: number, now: number = Date.now()): Promise<Protection | null> {
  await ensureDb();
  const [row] = await db
    .select()
    .from(table)
    .where(and(eq(table.kind, kind), eq(table.externalId, externalId), gt(table.until, new Date(now))));
  if (!row) return null;
  const [person] = await db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, row.userId));
  const name = person?.name && !person.name.includes("@") ? person.name : "Someone";
  const token = createHash("sha256").update(`${row.userId}\n${row.until.getTime()}`).digest("hex").slice(0, 32);
  return { kind, externalId, title: row.title, userId: row.userId, name, until: row.until, token };
}

/** The title is gone: the protection ends, and the person is told. Never throws: the removal has happened. */
export async function endProtection(p: Protection): Promise<void> {
  try {
    // Deleted first: a message is never sent twice.
    await db.delete(table).where(and(eq(table.kind, p.kind), eq(table.externalId, p.externalId), eq(table.userId, p.userId)));
    await notify({
      userIds: [p.userId],
      kind: "requests",
      title: "A title you kept was removed",
      body: `${p.title} has been removed from the library, although you asked to keep it.`,
      url: "/",
    });
  } catch (e) {
    console.warn(`[remove] the person who kept it wasn't told: ${logText(e)}`);
  }
}
