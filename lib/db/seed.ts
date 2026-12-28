// ============================================================
// AERIE — seed the minimal structural defaults (visibility groups and
// their section levels). Services and users are NOT seeded — they come
// from the declarative YAML config and the Admin UI. Idempotent.
// Also run by scripts/seed.ts, so no server-only imports here.
// ============================================================
import { ne } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";
import { DEFAULT_GROUPS, DEFAULT_SECTION_LEVELS, FALLBACK_GROUP_SETTING } from "./defaults";
import { SECTIONS, type SectionLevels } from "../auth/sections";

type DB = LibSQLDatabase<typeof schema>;

export async function seed(db: DB): Promise<void> {
  await db
    .insert(schema.groups)
    .values(DEFAULT_GROUPS.map(([name, label]) => ({ name, label })))
    .onConflictDoNothing();
  await seedSectionLevels(db);
}

const rowsFor = (groupName: string, levels: SectionLevels) =>
  SECTIONS.map((section) => ({ groupName, section, level: levels[section] }));

/**
 * Fill an empty section_permissions table. An installation that already has members keeps them
 * able to request: its groups get the levels of `friends`, which also becomes the fallback group.
 */
async function seedSectionLevels(db: DB): Promise<void> {
  const [seeded] = await db.select().from(schema.sectionPermissions).limit(1);
  if (seeded) return;

  const [member] = await db.select({ id: schema.users.id }).from(schema.users).where(ne(schema.users.role, "admin")).limit(1);
  const { friends, guests } = DEFAULT_SECTION_LEVELS;
  const rows = [...rowsFor("friends", friends), ...rowsFor("guests", member ? friends : guests)];
  if (!member) {
    await db.insert(schema.sectionPermissions).values(rows).onConflictDoNothing();
    return;
  }

  // Groups an operator added (config file) had the same rights as everyone else until now.
  const adminGroup = process.env.AERIE_ADMIN_GROUP?.trim() || "admins";
  for (const { name } of await db.select({ name: schema.groups.name }).from(schema.groups)) {
    if (name !== "friends" && name !== "guests" && name !== adminGroup) rows.push(...rowsFor(name, friends));
  }
  // One transaction: a crash can't leave the levels seeded without the fallback.
  await db.batch([
    db.insert(schema.sectionPermissions).values(rows).onConflictDoNothing(),
    db.insert(schema.deploymentSettings).values({ key: FALLBACK_GROUP_SETTING, value: "friends" }).onConflictDoNothing(),
  ]);
}
