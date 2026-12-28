// ============================================================
// AERIE — which services a person may see (server-only)
// ============================================================
import "server-only";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { countingGroups } from "@/lib/auth/sectionLevels";
import { isVisible } from "@/lib/visibility";
import type { AppUser, Category } from "@/lib/types";

export type ServiceCheck = (service: { id: string; cat: Category }) => boolean;

/**
 * The visibility check for this person. Fails closed: if the groups or rules can't
 * be read, a non-admin sees no service.
 */
export async function getServiceAccess(user: Pick<AppUser, "role" | "groups">): Promise<ServiceCheck> {
  if (user.role === "admin") return () => true;
  try {
    await ensureDb();
    const groups = await countingGroups(user.groups);
    // Read here, not through getVisibility(): that turns a failed read into "no rules".
    const rules = await db.select().from(schema.serviceVisibility);
    return (service) => isVisible(service, { role: "user", groups }, rules);
  } catch (e) {
    console.warn(`[visibility] rules not readable: ${e instanceof Error ? e.message : String(e)}`);
    return () => false;
  }
}
