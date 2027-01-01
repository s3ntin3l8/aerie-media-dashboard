import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import type { TraefikInstance } from "@/lib/types";

const data = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const portal = vi.hoisted(() => ({ role: "admin" as "admin" | "user" }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data.value, useSnapshot: (pick: (s: unknown) => unknown) => pick(data.value) }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => portal }));

import { TraefikNodes } from "@/components/views/system/TraefikNodes";

const node = (over: Partial<TraefikInstance> = {}): TraefikInstance => ({
  name: "edge-01", status: "ok", version: "3.1.0", role: "gateway",
  counts: { routers: 12, services: 10, middlewares: 4, warnings: 0 }, serves: ["sonarr"], ...over,
});

beforeEach(() => {
  portal.role = "admin";
  data.value = { traefikInstances: [node()], allServices: [{ id: "sonarr", name: "Sonarr" }] };
});

describe("System — Traefik nodes", () => {
  it("shows an admin each node's state, facts and services", () => {
    render(<TraefikNodes />);
    expect(screen.getByRole("heading", { name: "Traefik nodes" })).toBeInTheDocument();
    const row = screen.getByRole("listitem");
    expect(row).toHaveTextContent("edge-01gateway · v3.1.0 · 12 routersServes SonarrcheckRunning");
  });

  it("says when a node is unsteady or gone, and counts its warnings", () => {
    data.value = {
      traefikInstances: [
        node({ status: "degraded", role: undefined, version: undefined, serves: undefined, counts: { routers: 1, services: 1, middlewares: 0, warnings: 2 } }),
        node({ name: "media-01", status: "unreachable", counts: undefined, serves: ["gone"] }),
      ],
      allServices: [],
    };
    render(<TraefikNodes />);
    const [first, second] = screen.getAllByRole("listitem");
    expect(first).toHaveTextContent("edge-011 router · 2 warningswarningUnsteady");
    expect(second).toHaveTextContent("Serves goneerrorNot responding");
  });

  it("shows nothing to a member, or to an admin previewing as one", () => {
    // The preview keeps the admin's snapshot, so the nodes are still in it.
    portal.role = "user";
    const { container } = render(<TraefikNodes />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows nothing without nodes", () => {
    data.value = { traefikInstances: [] };
    const { container } = render(<TraefikNodes />);
    expect(container).toBeEmptyDOMElement();
  });
});
