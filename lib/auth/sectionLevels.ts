// ============================================================
// AERIE — resolve a user's level on every section (server-only)
// Separate from permissions.ts so lib/session.ts can use it without
// an import cycle.
// ============================================================
import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { FALLBACK_GROUP_SETTING } from "@/lib/db/defaults";
import { ADMIN_LEVELS, NO_LEVELS, atLeast, isLevel, isSection, type SectionLevels } from "@/lib/auth/sections";
import type { AppUser } from "@/lib/types";

/** The listed groups that count for someone: their own, else the fallback group, else none. */
export async function countingGroups(own: string[]): Promise<string[]> {
  const listed = new Set((await db.select({ name: schema.groups.name }).from(schema.groups)).map((g) => g.name));
  const matched = own.filter((g) => listed.has(g));
  if (matched.length > 0) return matched;
  const [fallback] = await db
    .select({ value: schema.deploymentSettings.value })
    .from(schema.deploymentSettings)
    .where(eq(schema.deploymentSettings.key, FALLBACK_GROUP_SETTING))
    .limit(1);
  return fallback?.value ? [fallback.value] : [];
}

/**
 * Admins have `write` everywhere. Anyone else gets, per section, the highest level of their
 * groups. Fails closed: if the levels can't be read, a non-admin has none.
 */
export async function getSectionLevels(user: Pick<AppUser, "role" | "groups">): Promise<SectionLevels> {
  if (user.role === "admin") return { ...ADMIN_LEVELS };
  const levels: SectionLevels = { ...NO_LEVELS };
  try {
    await ensureDb();
    const groups = await countingGroups(user.groups);
    if (groups.length === 0) return levels;
    const rows = await db.select().from(schema.sectionPermissions).where(inArray(schema.sectionPermissions.groupName, groups));
    for (const { section, level } of rows) {
      // A row only ever raises a level; unknown section or level names are ignored.
      if (isSection(section) && isLevel(level) && !atLeast(levels, section, level)) levels[section] = level;
    }
    return levels;
  } catch (e) {
    console.warn(`[permissions] levels not readable: ${e instanceof Error ? e.message : String(e)}`);
    return { ...NO_LEVELS };
  }
}
