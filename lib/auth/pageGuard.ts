// ============================================================
// AERIE — page-level section guard (server-only)
// A page the person may not open answers like a page that doesn't
// exist: the normal not-found page.
// ============================================================
import "server-only";
import { notFound } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { atLeast, type Level, type Section } from "@/lib/auth/sections";

export async function guardPage(section: Section, level: Level): Promise<void> {
  const user = await getSessionUser();
  if (!atLeast(user.levels, section, level)) notFound();
}
