// ============================================================
// AERIE — queue records that are imported already (server-only)
// Radarr and Sonarr refresh their queue only now and then, so
// after an import by hand it can still hold the old record.
// ============================================================
import "server-only";
import type { ArrQueueEntry } from "@/lib/integrations/clients/arrQueueFull";

/** Long enough for a refresh; a record that still has its problem after this is shown again. */
export const IMPORTED_FOR_MS = 5 * 60_000;

// One store per process: Next loads server actions and route handlers as separate modules.
const shared = globalThis as typeof globalThis & { __aerieImported?: Map<string, number> };
const marked = (shared.__aerieImported ??= new Map());

const keyOf = (serviceId: string, r: ArrQueueEntry) => `${serviceId}:${r.downloadId}:${r.id}`;

export function markImported(serviceId: string, records: ArrQueueEntry[]): void {
  const now = Date.now();
  for (const [key, at] of marked) if (now - at >= IMPORTED_FOR_MS) marked.delete(key);
  for (const r of records) marked.set(keyOf(serviceId, r), now);
}

export function asImported(serviceId: string, records: ArrQueueEntry[]): ArrQueueEntry[] {
  return records.map((r) => {
    const at = marked.get(keyOf(serviceId, r));
    return at !== undefined && Date.now() - at < IMPORTED_FOR_MS ? { ...r, trackedDownloadState: "imported" } : r;
  });
}

export const forgetImported = () => marked.clear();
