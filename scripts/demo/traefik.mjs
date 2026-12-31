/**
 * The demo's Traefik: a fake traefik-dashboard-aggregator (docs/services/traefik-aggregator.md, the only
 * source that reports nodes) with two nodes, routes to some of the demo's services and two addresses that
 * aren't in Aerie yet, plus the addresses the admin has already ignored.
 *
 * No route carries a certificate, so none shows up as a problem on System.
 */
import { createClient } from "@libsql/client";

/** The addresses Admin → Services offers to bring back. */
export const IGNORED_HOSTS = ["grafana.aerie.example", "status.aerie.example", "vault.aerie.example"];

/** Routed by each node; the ones with no service in the demo are found or ignored addresses. */
const NODES = [
  { name: "edge-01", role: "gateway", hosts: ["plex", "overseerr", "wiki", "photos", "status", "vault"] },
  { name: "media-01", role: "", hosts: ["bazarr", "prowlarr", "nzbget", "grafana"] },
];

/** `GET /api/snapshot` as the aggregator answers it. */
export function traefikSnapshot(now) {
  return {
    httpRouters: NODES.flatMap((node) =>
      node.hosts.map((host) => ({
        name: `${host}@docker`,
        rule: `Host(\`${host}.aerie.example\`)`,
        status: "enabled",
        serviceStatus: "ok",
        middlewares: [],
        tls: true,
        instance: node.name,
      })),
    ),
    certificates: [],
    middlewares: [],
    instances: NODES.map((node) => ({
      name: node.name,
      role: node.role,
      status: "ok",
      version: "3.3.4",
      lastScrape: now - 5_000,
      counts: { routers: node.hosts.length, services: node.hosts.length, middlewares: 2, warnings: 0 },
    })),
  };
}

/** Marks some addresses as ignored. The database must already be migrated, which it is once the admin exists. */
export async function createDemoTraefik({ databaseUrl }) {
  const client = createClient({ url: databaseUrl });
  try {
    await client.execute({
      sql: "INSERT OR REPLACE INTO deployment_settings (key, value) VALUES ('traefikDismissed', ?)",
      args: [JSON.stringify(IGNORED_HOSTS)],
    });
  } finally {
    client.close();
  }
}
