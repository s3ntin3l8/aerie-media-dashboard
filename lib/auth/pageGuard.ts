// ============================================================
// AERIE — page-level section guard (server-only)
// A page the person may not open answers like a page that doesn't
// exist: the normal not-found page.
// ============================================================
import "server-only";
import { notFound } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { atLeast, type Level, type Section } from "@/lib/auth/sections";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { getServiceConfigs } from "@/lib/integrations/registry";

export async function guardPage(section: Section, level: Level): Promise<void> {
  const user = await getSessionUser();
  if (!atLeast(user.levels, section, level)) notFound();
}

/** A hidden, an inactive and an unknown service answer alike, so they can't be told apart. */
export async function guardService(id: string): Promise<void> {
  const [sees, configs] = await Promise.all([getSessionUser().then(getServiceAccess), getServiceConfigs()]);
  const config = configs.find((c) => c.id === id);
  if (!config?.active || !sees(config)) notFound();
}
