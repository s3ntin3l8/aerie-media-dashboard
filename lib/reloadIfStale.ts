// ============================================================
// AERIE — a page from before the last deploy (client-safe)
// Its server actions are gone; only a reload brings the new ones.
// ============================================================
export function reloadIfStale(e: unknown): void {
  if (String(e).includes("Failed to find Server Action")) window.location.reload();
}
