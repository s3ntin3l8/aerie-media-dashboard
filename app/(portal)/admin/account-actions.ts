"use server";
// ============================================================
// AERIE — Admin · People: with which accounts a person watches
// (server action). Admin-guarded. What the admin can act on is
// returned as a reason: Next.js hides thrown messages in production.
// ============================================================
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { runOperation, safeErrorText } from "@/lib/admin/operations";
import { saveWatchAccounts, WatchAccountError } from "@/lib/admin/watchAccounts";
import type { WatchAccountsChange, WatchAccountsSave } from "@/lib/admin/watchAccountTypes";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import { logText } from "@/lib/logText";

const isChoice = (value: unknown) => value === undefined || value === null || (typeof value === "string" && value.trim() !== "");

export async function setWatchAccounts({ userId, plex, jellyfin }: WatchAccountsChange): Promise<WatchAccountsSave> {
  // Outside the try: a non-admin gets a thrown `forbidden`, not an `ok: false` result.
  await requireAdmin();
  if (typeof userId !== "string" || !isChoice(plex) || !isChoice(jellyfin) || (plex === undefined && jellyfin === undefined)) {
    return { ok: false, error: "That isn't a choice." };
  }
  try {
    await ensureDb();
    const [person] = await db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
    if (!person) return { ok: false, error: "That person no longer exists." };
    const servers = [plex !== undefined && "Plex", jellyfin !== undefined && "Jellyfin"].filter(Boolean).join(", ");
    await runOperation(
      { action: "Choose the account a person watches with", serviceId: plex !== undefined ? "tautulli" : "jellyfin", target: `${person.name} (${servers})` },
      () => saveWatchAccounts({ userId, plex, jellyfin }),
    );
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    if (e instanceof WatchAccountError) return { ok: false, error: e.message };
    console.warn(`[accounts] save failed: ${logText(safeErrorText(e))}`);
    return { ok: false, error: "The change couldn't be saved. Try again." };
  }
}
