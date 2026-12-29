// ============================================================
// AERIE — page-level section guard (server-only)
// A page the person may not open answers like a page that doesn't
// exist: the normal not-found page.
// ============================================================
import "server-only";
import { notFound } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { meetsAny, type Level, type Requirement, type Section } from "@/lib/auth/sections";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { getServiceConfigs } from "@/lib/integrations/registry";
import type { AppUser } from "@/lib/types";

/** Returns the user, so a page that needs them doesn't read the session twice. */
export async function guardPage(section: Section, level: Level): Promise<AppUser> {
  return guardPageAny([{ section, level }]);
}

/** For a page that any one of several levels opens. */
export async function guardPageAny(needs: readonly Requirement[]): Promise<AppUser> {
  const user = await getSessionUser();
  if (!meetsAny(user.levels, needs)) notFound();
  return user;
}

/** A hidden, an inactive and an unknown service answer alike, so they can't be told apart. */
export async function guardService(id: string): Promise<void> {
  const [sees, configs] = await Promise.all([getSessionUser().then(getServiceAccess), getServiceConfigs()]);
  const config = configs.find((c) => c.id === id);
  if (!config?.active || !sees(config)) notFound();
}
