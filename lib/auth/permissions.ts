// ============================================================
// AERIE — section permission checks for routes and actions (server-only)
// Levels come from the session (lib/session.ts), never from a request.
// ============================================================
import "server-only";
import { getSessionUser } from "@/lib/session";
import { atLeast, type Level, type Section } from "@/lib/auth/sections";
import type { AppUser } from "@/lib/types";

export { getSectionLevels } from "@/lib/auth/sectionLevels";

/** The signed-in user if they have at least `level` on `section`, else throws `forbidden`. */
export async function requireSection(section: Section, level: Level): Promise<AppUser> {
  const user = await getSessionUser();
  if (!atLeast(user.levels, section, level)) throw new Error("forbidden");
  return user;
}
