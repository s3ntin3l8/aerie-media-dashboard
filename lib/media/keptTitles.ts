// ============================================================
// AERIE — titles someone asked to keep (server-only)
// A protected title is never suggested for removal or removed.
// ============================================================
import "server-only";
import { gt } from "drizzle-orm";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import type { LibraryKind } from "@/lib/media/libraryTypes";

/** `movie:<tmdb>` or `series:<tvdb>`, as `externalId` is everywhere. */
export const keptKey = (kind: LibraryKind, externalId: number) => `${kind}:${externalId}`;

/** Everything protected right now. Throws when it can't be read: then nothing may be taken as unprotected. */
export async function protectedKeys(now: number = Date.now()): Promise<Set<string>> {
  await ensureDb();
  const rows = await db.select().from(schema.keptTitles).where(gt(schema.keptTitles.until, new Date(now)));
  return new Set(rows.map((r) => keptKey(r.kind, r.externalId)));
}
