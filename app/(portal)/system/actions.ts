"use server";
// ============================================================
// AERIE — put a problem on System away, and get it back
// Needs `system` write, and only ever changes the list of the session's
// own user. Both throw when it didn't work; the view words that itself.
// ============================================================
import { requireSection } from "@/lib/auth/permissions";
import { removeDismissal, saveDismissal } from "@/lib/data/dismissals";
import { checkDismissal, isDismissalKey, type DismissalInput } from "@/lib/dismissals";

async function manager() {
  const user = await requireSection("system", "write");
  // A defensive guest has no users row; saving would fail.
  if (user.id === "anon") throw new Error("forbidden");
  return user;
}

export async function dismissProblem(input: DismissalInput): Promise<void> {
  const user = await manager();
  const entry = checkDismissal(input);
  if (!entry) throw new Error("invalid");
  await saveDismissal(user.id, entry);
}

export async function restoreProblem(key: string): Promise<void> {
  const user = await manager();
  if (!isDismissalKey(key)) throw new Error("invalid");
  await removeDismissal(user.id, key);
}
