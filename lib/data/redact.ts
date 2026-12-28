// ============================================================
// AERIE — take a hidden service's identity out of data
// Items from a hidden service stay (a new film is still news),
// but nothing in them says which service they came from.
// ============================================================
import "server-only";
import { neutralArtworkUrl, sourceAlias } from "@/lib/sourceAlias";
import type { ServiceCheck } from "@/lib/auth/serviceAccess";
import type { Category, DiscoverItem, TraefikRoute } from "@/lib/types";

type Named = { id: string; cat: Category; name: string; host: string };

export interface Hidden {
  /** Is this a configured service the person may not see? */
  has(id: string): boolean;
  /** Does the text name a hidden service, by id, name or host? */
  mentions(text: string | undefined): boolean;
}

export function hiddenServices(services: Named[], sees: ServiceCheck): Hidden {
  const ids = new Set<string>();
  const words = new Set<string>();
  const shown = new Set<string>();
  for (const s of services) {
    const own = [s.id, s.name, s.host].map((w) => w?.trim().toLowerCase()).filter(Boolean);
    if (sees(s)) own.forEach((w) => shown.add(w));
    else {
      ids.add(s.id);
      own.forEach((w) => words.add(w));
    }
  }
  // What a visible service is also called stays sayable.
  const patterns = [...words]
    .filter((w) => !shown.has(w))
    .map((w) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`, "i"));
  return {
    has: (id) => ids.has(id),
    mentions: (text) => Boolean(text) && patterns.some((p) => p.test(text!)),
  };
}

/** The tag to send for data that came from `service`. */
export function tagFor(service: string, hidden: Hidden): string {
  return hidden.has(service) ? sourceAlias(service) : service;
}

/** Item ids often start with the service id ("sonarr-12"). */
export function idFor(id: string, hidden: Hidden): string {
  const service = id.split("-", 1)[0];
  return hidden.has(service) ? `${sourceAlias(service)}${id.slice(service.length)}` : id;
}

/** Drop the watch links of a hidden media server, and the Radarr/Sonarr address. */
export function withoutHiddenLinks<T extends Pick<DiscoverItem, "plexUrl" | "jellyfinItemId" | "serviceUrl">>(item: T, hidden: Hidden): T {
  const { serviceUrl: _serviceUrl, ...rest } = item;
  if (hidden.has("plex")) delete rest.plexUrl;
  if (hidden.has("jellyfin")) delete rest.jellyfinItemId;
  return rest as T;
}

/** A visible service's route can still name others (shared rules, certificates, instances). */
export function redactRoute(route: TraefikRoute, hidden: Hidden): TraefikRoute {
  const keep = (text: string) => !hidden.mentions(text);
  const text = (value: string) => (keep(value) ? value : "");
  return {
    ...route,
    via: route.via && keep(route.via) ? route.via : undefined,
    instance: route.instance && keep(route.instance) ? route.instance : undefined,
    router: text(route.router),
    rule: text(route.rule),
    hosts: route.hosts.filter(keep),
    middlewares: route.middlewares.filter(keep),
    middlewareDetail: route.middlewareDetail?.filter((m) => keep(m.name) && keep(m.type)),
    cert: route.cert && {
      ...route.cert,
      domains: route.cert.domains.filter(keep),
      issuer: route.cert.issuer && keep(route.cert.issuer) ? route.cert.issuer : undefined,
      resolver: route.cert.resolver && keep(route.cert.resolver) ? route.cert.resolver : undefined,
    },
  };
}

/** Every artwork link anywhere in `value`, rewritten to its neutral form. */
export function neutralArtwork<T>(value: T): T {
  if (typeof value === "string") return neutralArtworkUrl(value) as T;
  if (Array.isArray(value)) return value.map(neutralArtwork) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, neutralArtwork(v)])) as T;
  }
  return value;
}
