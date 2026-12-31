// The demo's fake Traefik aggregator (scripts/demo/traefik.mjs), read by the real client, and the
// addresses it leaves for Admin → Services.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { createClient } from "@libsql/client";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { mockClientsRegistry, mockEnv } from "./clientsMocks";

const demo = vi.hoisted(() => ({ url: "" }));
vi.mock("@/lib/integrations/registry", () => ({
  ...mockClientsRegistry(),
  getServiceConfigs: vi.fn(async () => [{ id: "traefik", name: "Traefik", logoSlug: "traefik", active: true }]),
}));
vi.mock("@/lib/env", () => mockEnv());

import { getServiceCredentials } from "@/lib/integrations/registry";
import { traefikInstances, traefikRoutes } from "@/lib/integrations/clients";
import { startUpstream } from "../../scripts/demo/upstream.mjs";
import { GATUS_NAMES, SERVICES } from "../../scripts/demo/config.mjs";
import { createDemoTraefik, IGNORED_HOSTS } from "../../scripts/demo/traefik.mjs";

let upstream: { url: string; close: () => Promise<void> };
beforeAll(async () => {
  upstream = await startUpstream({ port: 0 });
  demo.url = upstream.url;
  vi.mocked(getServiceCredentials).mockImplementation((async (id: string) => ({ baseUrl: `${demo.url}/${id}`, apiKey: null, insecureTls: false })) as never);
});
afterAll(() => upstream.close());

describe("the demo's Traefik", () => {
  it("routes two addresses that are no service and not ignored", async () => {
    const hosts = (await traefikRoutes()).flatMap((r) => r.hosts);
    const known = [...SERVICES.map((s: { id: string }) => `${s.id}.aerie.example`), ...IGNORED_HOSTS];
    expect(hosts.filter((h) => !known.includes(h))).toEqual(["wiki.aerie.example", "photos.aerie.example"]);
  });

  it("reports nodes that route services, and no certificate to complain about", async () => {
    expect((await traefikInstances()).map((n) => [n.name, n.status])).toEqual([["edge-01", "ok"], ["media-01", "ok"]]);
    expect((await traefikRoutes()).every((r) => r.cert === undefined && r.instance)).toBe(true);
  });

  it("isn't checked by Gatus, so the status history stays as it was", () => {
    expect(GATUS_NAMES).not.toContain("Traefik");
    expect(SERVICES.at(-1)?.id).toBe("traefik");
  });

  it("marks the ignored addresses in the demo's database", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "demo-traefik-"));
    const databaseUrl = `file:${path.join(dir, "a.db")}`;
    const client = createClient({ url: databaseUrl });
    try {
      await client.execute("CREATE TABLE deployment_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
      await createDemoTraefik({ databaseUrl });
      const { rows } = await client.execute("SELECT value FROM deployment_settings WHERE key = 'traefikDismissed'");
      expect(JSON.parse(String(rows[0].value))).toEqual(IGNORED_HOSTS);
    } finally {
      client.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
