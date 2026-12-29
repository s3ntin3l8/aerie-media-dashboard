// ============================================================
// AERIE — a person's levels without their session (server-only)
// For background work and notifications. Role and groups are those of
// the person's last visit (users.role, users.groups); the levels are
// worked out now, so a changed permission counts at once.
// ============================================================
import "server-only";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { getSectionLevels } from "@/lib/auth/sectionLevels";
import { NO_LEVELS } from "@/lib/auth/sections";
import type { AppUser } from "@/lib/types";

/** Everyone who has signed in. Throws when the users can't be read: "nobody" would be a wrong answer. */
export async function storedViewers(): Promise<AppUser[]> {
  await ensureDb();
  const rows = await db.select().from(schema.users);
  return Promise.all(
    rows.map(async (row): Promise<AppUser> => {
      const role = row.role === "admin" ? "admin" : "user";
      const base = { id: row.id, name: row.name, email: row.email, role, groups: row.groups ?? [] } as const;
      // Unknown groups are not "no groups": those would count as the fallback group.
      const known = role === "admin" || row.groups != null;
      return { ...base, levels: known ? await getSectionLevels(base) : { ...NO_LEVELS } };
    }),
  );
}
