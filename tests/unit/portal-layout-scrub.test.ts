import { describe, it, expect, vi } from "vitest";
import React from "react";

// Renders the real layout with the real scrubForMember(), and reads what reaches
// DataProvider: everything passed there is serialized into the member's page.
const session = vi.hoisted(() => ({ user: {} as Record<string, unknown> }));

vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn(async () => () => true) }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => ({ get: () => null })) }));
vi.mock("@/auth", () => ({ auth: vi.fn(async () => session) }));
vi.mock("@/lib/data/snapshot", async () => {
  const { emptySnapshot } = await import("../snapshotFixture");
  return {
  getSnapshotFast: vi.fn(async () => ({
    stale: false,
    snapshot: {
      ...emptySnapshot(),
      activeStreams: 1,
      nowPlaying: [{ id: "s1", user: "Sam Other" }],
      requests: [
        { id: "mine", portalUser: "mia@x", requesterName: "Mia", requesterEmail: "mia@x" },
        { id: "theirs", portalUser: "sam@x", requesterName: "Sam Other", requesterEmail: "sam@x" },
        { id: "nobody", requesterName: "Ghost", requesterEmail: "ghost@x" },
      ],
    },
  })),
  };
});
vi.mock("@/lib/data/dismissals", () => ({ dismissalsFor: vi.fn(async () => undefined) }));
vi.mock("@/lib/integrations/registry", () => ({
  mirrorUser: vi.fn(async () => {}),
  getFavorites: vi.fn(async () => []),
  getDashboards: vi.fn(async () => null),
}));
vi.mock("@/lib/env", () => ({ authConfigured: false }));
vi.mock("@/lib/auth/sectionLevels", async () => ({ getSectionLevels: vi.fn(async () => (await import("../levels")).MEMBER_LEVELS) }));
vi.mock("@/lib/auth/permissions", () => ({ getSectionLevels: vi.fn(async () => ({})) }));
vi.mock("@/components/portal/PortalProvider", () => ({ PortalProvider: () => null }));
vi.mock("@/components/portal/DataProvider", () => ({ DataProvider: () => null }));
vi.mock("@/components/mobile/MobileShell", () => ({ MobileShell: () => null }));
vi.mock("@/components/mobile/MobileProvider", () => ({ MobileProvider: () => null }));

import PortalLayout from "@/app/(portal)/layout";
import { DataProvider } from "@/components/portal/DataProvider";
import type { Snapshot } from "@/lib/data/snapshot";

async function seedFor(role: "admin" | "user"): Promise<Snapshot> {
  session.user = { name: "Mia", email: "mia@x", role };
  const tree = (await PortalLayout({ children: React.createElement("div") })) as React.ReactElement<{
    children: React.ReactElement<{ children: React.ReactElement<{ initial: Snapshot }> }>;
  }>;
  const provider = tree.props.children.props.children;
  expect(provider.type).toBe(DataProvider);
  return provider.props.initial;
}

describe("PortalLayout — first page load data", () => {
  it("seeds a member with only their own requests and nobody else's name or email", async () => {
    const seed = await seedFor("user");
    expect(seed.requests).toEqual([{ id: "mine", portalUser: "mia@x", requesterName: "Mia" }]);
    expect(seed.nowPlaying).toEqual([]);
    expect(seed.activeStreams).toBe(0);
    expect(JSON.stringify([seed.requests, seed.nowPlaying])).not.toMatch(/Sam|Ghost|sam@|ghost@/);
  });

  it("seeds an admin with the unfiltered lists", async () => {
    const seed = await seedFor("admin");
    expect(seed.requests.map((r) => r.id)).toEqual(["mine", "theirs", "nobody"]);
    expect(seed.requests[0].requesterEmail).toBe("mia@x");
    expect(seed.nowPlaying).toHaveLength(1);
  });
});
