// A person's picture is found by account (e-mail, Plex account id), never by name.
import { describe, it, expect, vi } from "vitest";

const svc = (id: string) => ({
  id, name: id, cat: "stream", icon: "dns", logoSlug: null, embeddable: false, central: false, centralLabel: null,
  host: `${id}.test`, baseUrl: `https://${id}.test`, internalUrl: null, version: null, note: null,
  sortOrder: 0, monitoringKey: null, insecureTls: false, active: true, keepAlive: false,
});
const CONFIGS = [svc("tautulli"), svc("overseerr")];
const member = (id: string, email: string) => ({ id, name: "Alex", email, role: "user", linked: true });

vi.mock("@/lib/integrations/registry", () => ({
  getServiceConfigs: vi.fn(async () => CONFIGS),
  getServiceSecret: vi.fn(async () => "key"),
  getAllServiceSecrets: vi.fn(async (kind?: string) => new Map(kind === "forwardAuth" ? [] : CONFIGS.map((c) => [c.id, "key"]))),
  getServiceCredentials: vi.fn(async (id: string) => ({ baseUrl: `https://${id}.test`, apiKey: "key", insecureTls: false })),
  isConfigured: vi.fn(async () => true),
  configMatchesLogo: vi.fn((c: { id: string }, slug: string) => c.id === slug),
  getServiceConfigsByLogo: vi.fn(async (slug: string) => CONFIGS.filter((c) => c.id === slug)),
  getGroups: vi.fn(async () => []),
  getVisibility: vi.fn(async () => []),
  getMembers: vi.fn(async () => [member("u1", "one@x"), member("u2", "two@x"), member("u3", "other@x")]),
  getDeploymentSetting: vi.fn(async () => null),
  updateServiceVersion: vi.fn(async () => {}),
}));
vi.mock("@/lib/env", () => ({
  env: { adminGroup: "admins", adminEmails: [], brand: "AERIE", portalUrl: "https://x", encryptionKey: "0".repeat(64), authSecret: "test", databaseUrl: "file::memory:" },
  authConfigured: true,
}));
vi.mock("@/lib/db/bootstrap", () => ({ ensureDb: vi.fn(async () => {}) }));
vi.mock("@/lib/db/client", () => ({ schema: { accountLinks: {} }, db: { select: () => ({ from: async () => [] }) } }));

// Two Plex accounts with the same friendly name and different pictures.
const plexUser = (id: number, email: string) => ({ user_id: id, username: `alex${id}`, friendly_name: "Alex", email, user_thumb: `/users/${id}/avatar` });
const request = (id: number, email: string) => ({
  id, type: "movie", status: 1, createdAt: "2026-01-01T00:00:00Z",
  media: { tmdbId: id, status: 2 }, requestedBy: { id, displayName: "Alex", email },
});

vi.mock("@/lib/integrations/http", () => ({
  fetchJson: vi.fn(async (url: string) => {
    if (url.includes("cmd=get_users")) return { response: { data: [plexUser(11, "one@x"), plexUser(22, "two@x")] } };
    if (url.includes("cmd=get_home_stats")) {
      return { response: { data: [{ stat_id: "top_users", rows: [
        { friendly_name: "Alex", user_id: 11, total_plays: 9 },
        { friendly_name: "Alex", user_id: 22, total_plays: 8 },
        { friendly_name: "Alex", total_plays: 7 },
      ] }] } };
    }
    if (url.includes("/api/v1/request?")) return { results: [request(1, "one@x"), request(2, "two@x"), request(3, "other@x")] };
    return {};
  }),
  fetchJsonRaw: vi.fn(async () => ({})),
  fetchRaw: vi.fn(async () => ({ status: 200, headers: { get: () => null } })),
  IntegrationError: class IntegrationError extends Error {},
}));

import { getSnapshot } from "@/lib/data/snapshot";

const picture = (id: number) => expect.stringContaining(encodeURIComponent(`/users/${id}/avatar`));

describe("getSnapshot — two accounts with one name", () => {
  it("gives each requester their own picture, and none without a matching address", async () => {
    const { requests } = await getSnapshot();
    expect(requests.map((r) => r.requesterAvatar)).toEqual([picture(11), picture(22), undefined]);
  });

  it("gives each member their own picture, and none without a matching address", async () => {
    const { users } = await getSnapshot();
    expect(users.map((u) => u.avatar)).toEqual([picture(11), picture(22), undefined]);
  });

  it("finds top viewers' pictures by account and keeps the account id on the server", async () => {
    const snap = await getSnapshot();
    expect(snap.topStats?.users.map((u) => u.avatar)).toEqual([picture(11), picture(22), undefined]);
    for (const u of snap.topStats!.users) expect(u).not.toHaveProperty("userId");
    expect(JSON.stringify(snap.topStats)).not.toContain("userId");
    // How many watched a title goes nowhere near the browser.
    expect(snap.topStats).not.toHaveProperty("popular");
  });
});
