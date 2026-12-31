"use server";
// ============================================================
// AERIE — Admin → Activity read (server action). Admin-guarded.
// Loaded when the page opens, deliberately not part of the snapshot.
// ============================================================
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { operationPage, type OperationPage, type OperationQuery } from "@/lib/admin/operations";

const text = (v: unknown) => (typeof v === "string" && v.length > 0 && v.length <= 320 ? v : undefined);

/** Anything that isn't a filter is dropped: what arrives comes from the browser. */
export async function getOperations(query?: OperationQuery): Promise<OperationPage> {
  await requireAdmin();
  const { failed, userId, serviceId, before } = query ?? {};
  return operationPage({
    failed: failed === true,
    userId: text(userId),
    serviceId: text(serviceId),
    before: Number.isSafeInteger(before) && before! > 0 ? before : undefined,
  });
}
