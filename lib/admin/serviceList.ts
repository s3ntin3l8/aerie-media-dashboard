// ============================================================
// AERIE — Admin · Services: what the list says (pure, client-safe)
// Order, heading, who sees a service and how it opens. A new kind of
// problem adds a rank here and a case in serviceHeading().
// ============================================================
import { connectionOf, type ConnectionKind } from "@/lib/admin/connection";
import { byUsualAccess } from "@/lib/admin/permissions";
import { isMonitored, numberWord } from "@/lib/systemProblems";
import type { VisibilityRow } from "@/lib/integrations/registry";
import type { Service } from "@/lib/types";
import { isVisible } from "@/lib/visibility";

/** Connections that need someone, the most urgent first. */
const PROBLEMS: ConnectionKind[] = ["key", "down"];

function rank(s: Service): number {
  const at = PROBLEMS.indexOf(connectionOf(s)?.kind as ConnectionKind);
  return at < 0 ? PROBLEMS.length : at;
}

/** Services with a problem first, the rest by name. */
export function orderServices(services: Service[]): Service[] {
  return [...services].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/** By name or address. */
export function filterServices(services: Service[], query: string): Service[] {
  const q = query.trim().toLowerCase();
  if (!q) return services;
  return services.filter((s) => s.name.toLowerCase().includes(q) || s.host.toLowerCase().includes(q));
}

export interface ServiceHeading {
  title: string;
  /** Of the services that are checked and turned on, how many answer. */
  answering: number;
  checked: number;
  /** Those that don't respond, by name. */
  down: Service[];
  /** Those that refuse their key, by name. */
  refused: Service[];
}

export function serviceHeading(services: Service[]): ServiceHeading {
  const ordered = orderServices(services);
  const down = ordered.filter((s) => connectionOf(s)?.kind === "down");
  // Also one that doesn't respond: its row says that, but it still needs a new key.
  const refused = ordered.filter((s) => s.active && s.keyRefused);
  const checked = services.filter((s) => s.active && isMonitored(s)).length;
  const n = down.length;
  const keys = refused.length;
  const title =
    services.length === 0 ? "No services yet."
    : keys > 0 ? `${numberWord(keys)} ${keys === 1 ? "service needs a new key" : "services need new keys"}.`
    // Nothing checked is not the same as nothing wrong.
    : checked === 0 ? "No service is checked."
    : n === 0 ? "Every service is connected."
    : `${numberWord(n)} ${n === 1 ? "service isn’t" : "services aren’t"} responding.`;
  // One that refuses its key doesn't count as answering.
  const silent = n + refused.filter((s) => isMonitored(s) && !down.includes(s)).length;
  return { title, answering: checked - silent, checked, down, refused };
}

/** "Bazarr", "Bazarr and Sonarr", "Bazarr, Radarr and Sonarr". */
export function listNames(names: string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The groups that see it. The admin group always does, so it isn't named. A turned-off service is
 *  hidden from every group, whatever its rules say. */
export function whoSees(
  service: Pick<Service, "id" | "cat" | "active">,
  groups: { name: string; label?: string | null }[],
  visibility: VisibilityRow[],
  adminGroup: string,
): string {
  if (!service.active) return "Only admins";
  const names = groups
    .filter((g) => g.name !== adminGroup && isVisible(service, { role: "user", groups: [g.name] }, visibility))
    .sort(byUsualAccess)
    .map((g) => g.label ?? g.name);
  return names.join(", ") || "Only admins";
}

export function howItOpens(s: Pick<Service, "embeddable" | "keepAlive">): string {
  if (!s.embeddable) return "In a new tab";
  return s.keepAlive ? "In Aerie, stays open" : "In Aerie";
}
