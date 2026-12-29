// ============================================================
// AERIE — which Gatus endpoint belongs to a service (server-only)
// ============================================================
import "server-only";
import type { ServiceHealth } from "@/lib/integrations/clients/gatus";

/** By the configured monitoring key, else by the service's id or name. */
export function findHealth<T extends Pick<ServiceHealth, "key" | "name">>(
  health: T[],
  service: { id: string; name: string; monitoringKey?: string | null },
): T | undefined {
  const { id, name, monitoringKey } = service;
  return monitoringKey
    ? health.find((x) => x.key === monitoringKey)
    : health.find((x) => x.key === id || x.name.toLowerCase() === name.toLowerCase());
}
