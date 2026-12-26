"use server";
// ============================================================
// AERIE — Admin → Operations read (server action). Admin-guarded.
// Loaded when the tab opens, deliberately not part of the snapshot.
// ============================================================
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { recentOperations, type OperationEntry } from "@/lib/admin/operations";

export async function getOperations(): Promise<OperationEntry[]> {
  await requireAdmin();
  return recentOperations();
}
