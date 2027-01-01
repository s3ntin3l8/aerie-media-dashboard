import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import { levelsFor } from "../levels";

// How the client copes with data whose source the person may not see (lib/sourceAlias.ts).
vi.mock("@/app/(portal)/requests/actions", () => ({}));
vi.mock("@/app/(portal)/actions", () => ({}));
vi.mock("next/navigation", () => ({ usePathname: () => "/s/sonarr", useRouter: () => ({ push: vi.fn() }) }));
const portal = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => portal.value }));
const data = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data.value, useSnapshot: (pick: (s: unknown) => unknown) => pick(data.value), useSnapshotTime: () => Date.now() }));

import { ServiceViewById } from "@/components/views/Launcher";

describe("an admin previewing as a member", () => {
  const sonarr = { id: "sonarr", cat: "automation", embeddable: true, keepAlive: false };
  const preview = () => {
    portal.value = { user: { id: "a", role: "admin" }, role: "user", levels: levelsFor("user"), keptAliveIds: [] };
    data.value = { services: [sonarr], visibility: [] };
  };

  it("gets the not-found view for a service friends can't see", () => {
    preview();
    render(<ServiceViewById serviceId="sonarr" />);
    expect(screen.getByText("Page not found.")).toBeInTheDocument();
  });
});
