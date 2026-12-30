// "Not watched for long" in the demo: the real list and removal against the running fake upstream.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { startUpstream } from "../../scripts/demo/upstream.mjs";

const up = vi.hoisted(() => ({ url: "" }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/integrations/forwardAuth", () => ({ getForwardAuthConfig: vi.fn(async () => null), forwardAuthHeaders: vi.fn() }));
vi.mock("@/lib/auth/permissions", () => ({ requireSection: vi.fn(async () => ({ id: "u1", name: "Bo", role: "admin" })) }));
vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(async () => ["radarr", "sonarr", "overseerr", "tautulli"].map((id) => ({ id, active: true }))),
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `${up.url}/${id}`, apiKey: "demo", insecureTls: false })),
  getServiceSecret: vi.fn(async () => "demo"),
  getDeploymentSetting: vi.fn(async () => null),
}));

import { removeUnwatched } from "@/app/(portal)/library/space/actions";
import { ensureDb } from "@/lib/db/bootstrap";
import { getUnwatched } from "@/lib/media/unwatched";
import { recycleBin } from "@/lib/media/recycleBin";

let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  await ensureDb();
  server = await startUpstream();
  up.url = server.url;
});
afterAll(() => server.close());

describe("demo unwatched", () => {
  it("lists old movies nobody watched, and removes them", async () => {
    const before = await getUnwatched({ role: "admin" }, 1, true);
    expect(before.history.known).toBe(true);
    expect(before.unchecked).toEqual([]);
    expect(before.items.map((t) => t.title)).toEqual(["Salt Meridian", "The Far Quay", "The Cartographer's Daughter"]);
    const bins = { movie: await recycleBin("radarr"), series: await recycleBin("sonarr") };
    const r = await removeUnwatched({ titles: before.items.map(({ kind, externalId }) => ({ kind, externalId })), bins });
    expect(r).toMatchObject({ ok: true });
    expect(r.ok && r.results.map((x) => [x.status, x.message])).toEqual(before.items.map(() => ["removed", undefined]));
    expect((await getUnwatched({ role: "admin" }, 1, true)).items).toEqual([]);
  });
});
