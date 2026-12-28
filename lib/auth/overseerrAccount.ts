// ============================================================
// AERIE — which Overseerr account a portal user is (server-only)
// ============================================================
import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { matchOverseerrUserId, overseerrUsers } from "@/lib/integrations/clients";
import type { AppUser } from "@/lib/types";

/** Look up the explicit accountLinks override for a portal user (manual link wins). Throws if unreadable. */
async function linkedOverseerrUserId(portalUserId: string): Promise<number | undefined> {
  await ensureDb();
  const rows = await db.select({ id: schema.accountLinks.overseerrUserId }).from(schema.accountLinks).where(eq(schema.accountLinks.portalUserId, portalUserId)).limit(1);
  const v = rows[0]?.id;
  return v ? Number(v) : undefined;
}

/**
 * Resolve a portal user to an Overseerr user id:
 * explicit accountLinks override first, else match by email (case-insensitive).
 * `failed` means a read went wrong, so a missing id doesn't prove there is no account, and an
 * e-mail match may be standing in for a link that couldn't be read.
 */
export async function resolveOverseerrUserId(user: Pick<AppUser, "id" | "email">): Promise<{ id?: number; failed: boolean }> {
  let failed = false;
  try {
    const override = await linkedOverseerrUserId(user.id);
    if (override) return { id: override, failed };
  } catch {
    failed = true;
  }
  try {
    return { id: matchOverseerrUserId(await overseerrUsers(), user.email), failed };
  } catch {
    return { failed: true };
  }
}
