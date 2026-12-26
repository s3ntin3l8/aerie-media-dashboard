// ============================================================
// AERIE — admin guard for server actions (server-only)
// ============================================================
import "server-only";
import { getSessionUser } from "@/lib/session";
import type { AppUser } from "@/lib/types";

/** The signed-in admin, or throws `forbidden`. */
export async function requireAdmin(): Promise<AppUser> {
  const user = await getSessionUser();
  if (user.role !== "admin") throw new Error("forbidden");
  return user;
}
