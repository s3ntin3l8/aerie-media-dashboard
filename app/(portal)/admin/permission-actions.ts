"use server";
// ============================================================
// AERIE — Admin → Permissions (server actions). Admin-guarded.
// Read when the tab opens, deliberately not part of the snapshot.
// Writes return a reason instead of throwing for anything the admin
// can act on: Next.js hides thrown messages in production.
// ============================================================
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { env } from "@/lib/env";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { isLevel, isSection, NO_LEVELS, type Level, type Section, type SectionLevels } from "@/lib/auth/sections";
import { FALLBACK_GROUP_SETTING, defaultGroups } from "@/lib/db/defaults";
import { allowedLevels, type PermissionsData, type SaveResult } from "@/lib/admin/permissions";

const isBuiltin = (name: string) => defaultGroups().some(([n]) => n === name);
const fail = (error: string): SaveResult => ({ ok: false, error });

/** Admin check first (a refusal throws), then the write; a database error becomes a reason. */
async function save(write: () => Promise<SaveResult>): Promise<SaveResult> {
  await requireAdmin();
  try {
    await ensureDb();
    const result = await write();
    if (result.ok) revalidatePath("/admin");
    return result;
  } catch (e) {
    console.warn(`[permissions] save failed: ${e instanceof Error ? e.message : String(e)}`);
    return fail("The change couldn't be saved. Try again.");
  }
}

async function groupExists(name: string): Promise<boolean> {
  const rows = await db.select({ name: schema.groups.name }).from(schema.groups).where(eq(schema.groups.name, name)).limit(1);
  return rows.length > 0;
}

export async function getPermissions(): Promise<PermissionsData> {
  await requireAdmin();
  await ensureDb();
  const [groups, levels, fallback] = await Promise.all([
    db.select().from(schema.groups),
    db.select().from(schema.sectionPermissions),
    db.select().from(schema.deploymentSettings).where(eq(schema.deploymentSettings.key, FALLBACK_GROUP_SETTING)).limit(1),
  ]);
  const builtins = defaultGroups().map(([n]) => n);
  const rank = (name: string) => {
    const i = builtins.indexOf(name);
    return i < 0 ? builtins.length : i;
  };
  const members = groups
    .filter((g) => g.name !== env.adminGroup)
    .sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name))
    .map((g) => {
      const own: SectionLevels = { ...NO_LEVELS };
      for (const row of levels) {
        if (row.groupName === g.name && isSection(row.section) && isLevel(row.level)) own[row.section] = row.level;
      }
      return { name: g.name, label: g.label, builtin: isBuiltin(g.name), levels: own };
    });
  const stored = fallback[0]?.value;
  return {
    adminGroup: { name: env.adminGroup, label: groups.find((g) => g.name === env.adminGroup)?.label ?? null },
    groups: members,
    fallbackGroup: stored && members.some((g) => g.name === stored) ? stored : null,
  };
}

export async function setSectionLevel(group: string, section: Section, level: Level): Promise<SaveResult> {
  return save(async () => {
    if (!isSection(section)) return fail("Unknown section.");
    if (!isLevel(level) || !allowedLevels(section).includes(level)) return fail("That level isn't available for this section.");
    if (group === env.adminGroup) return fail("Admins can always do everything.");
    if (typeof group !== "string" || !(await groupExists(group))) return fail("That group no longer exists.");
    await db
      .insert(schema.sectionPermissions)
      .values({ groupName: group, section, level })
      .onConflictDoUpdate({ target: [schema.sectionPermissions.groupName, schema.sectionPermissions.section], set: { level } });
    return { ok: true };
  });
}

/** A new group starts with `none` everywhere. */
export async function addGroup(name: string): Promise<SaveResult> {
  return save(async () => {
    const trimmed = typeof name === "string" ? name.trim() : "";
    if (!trimmed) return fail("Enter the group's name.");
    if (trimmed === env.adminGroup) return fail("That is the admin group. It can always do everything.");
    if (await groupExists(trimmed)) return fail("That group is already listed.");
    // One transaction. Leftover rows of an earlier group of this name must not come back to life.
    await db.batch([
      db.delete(schema.sectionPermissions).where(eq(schema.sectionPermissions.groupName, trimmed)),
      db.delete(schema.serviceVisibility).where(eq(schema.serviceVisibility.groupName, trimmed)),
      db.insert(schema.groups).values({ name: trimmed }),
    ]);
    return { ok: true };
  });
}

export async function removeGroup(name: string): Promise<SaveResult> {
  return save(async () => {
    if (name === env.adminGroup) return fail("The admin group can't be removed.");
    if (isBuiltin(name)) return fail("Built-in groups can't be removed.");
    if (typeof name !== "string" || !(await groupExists(name))) return fail("That group no longer exists.");
    // Deletes its rows explicitly rather than relying on foreign keys being enforced.
    await db.batch([
      db.delete(schema.sectionPermissions).where(eq(schema.sectionPermissions.groupName, name)),
      db.delete(schema.serviceVisibility).where(eq(schema.serviceVisibility.groupName, name)),
      db.delete(schema.deploymentSettings).where(and(eq(schema.deploymentSettings.key, FALLBACK_GROUP_SETTING), eq(schema.deploymentSettings.value, name))),
      db.delete(schema.groups).where(eq(schema.groups.name, name)),
    ]);
    return { ok: true };
  });
}

/** The group that people in none of the listed groups count as; null → no access. */
export async function setFallbackGroup(name: string | null): Promise<SaveResult> {
  return save(async () => {
    if (name === null) {
      await db.delete(schema.deploymentSettings).where(eq(schema.deploymentSettings.key, FALLBACK_GROUP_SETTING));
      return { ok: true };
    }
    if (name === env.adminGroup) return fail("The admin group can't be the fallback.");
    if (typeof name !== "string" || !(await groupExists(name))) return fail("That group no longer exists.");
    await db
      .insert(schema.deploymentSettings)
      .values({ key: FALLBACK_GROUP_SETTING, value: name })
      .onConflictDoUpdate({ target: schema.deploymentSettings.key, set: { value: name } });
    return { ok: true };
  });
}
