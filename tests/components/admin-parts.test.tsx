import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import React from "react";

// Each Admin address has its own view: a row of links between the parts, a large heading and
// the part's content (stubbed here, each has its own tests).
const data = vi.hoisted(() => ({ allServices: [] as { id: string; hasSecret: boolean }[] }));
vi.mock("@/components/portal/DataProvider", () => ({
  useData: () => ({ ...data, groups: [], visibility: [], adminGroup: "admins" }),
  useRefresh: () => vi.fn(),
  usePatchData: () => vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ user: { id: "u1", role: "admin" }, keptAliveIds: [], setModalOpen: vi.fn() }) }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => false }));
vi.mock("@/app/(portal)/admin/actions", () => ({}));
vi.mock("@/components/views/admin/AdminServices", () => ({ AdminServices: () => <div>services content</div> }));
vi.mock("@/components/views/admin/AdminMembers", () => ({ AdminMembers: () => <div>members content</div> }));
vi.mock("@/components/views/admin/AdminPermissions", () => ({ AdminPermissions: () => <div>permissions content</div> }));
// One part is real, so the wiring between a view and its part is exercised too.
vi.mock("@/app/(portal)/admin/operations-actions", () => ({ getOperations: vi.fn(async () => ({ entries: [], more: false, people: [], services: [] })) }));
vi.mock("@/components/views/admin/AdminVisibility", () => ({ AdminVisibility: () => <div>visibility content</div> }));
vi.mock("@/components/views/admin/AdminPlex", () => ({ AdminPlex: () => <div>plex content</div> }));

import { ServicesView } from "@/components/views/admin/ServicesView";
import { PeopleView } from "@/components/views/admin/PeopleView";
import { PermissionsView } from "@/components/views/admin/PermissionsView";
import { ActivityView } from "@/components/views/admin/ActivityView";
import { VisibilityView } from "@/components/views/admin/VisibilityView";
import { PlexView } from "@/components/views/admin/PlexView";

const row = () => within(screen.getByRole("navigation", { name: "Admin" })).getAllByRole("link");

beforeEach(() => {
  data.allServices = [{ id: "plex", hasSecret: true }];
});

describe("Admin parts", () => {
  it.each([
    ["Services", ServicesView, "Services", "services content"],
    ["People", PeopleView, "Whose requests need an OK?", "members content"],
    ["Permissions", PermissionsView, "Who can do what", "permissions content"],
    ["Activity", ActivityView, "What people changed", "Nothing has been changed from Aerie yet."],
    ["Visibility", VisibilityView, "Who sees which service", "visibility content"],
    ["Plex", PlexView, "Looking after Plex", "plex content"],
  ])("%s shows its heading and content, and marks its link", async (part, View, heading, content) => {
    render(<View />);
    expect(screen.getByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
    expect(await screen.findByText(content)).toBeInTheDocument();
    expect(row().filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.textContent)).toEqual([part]);
    expect(screen.queryByRole("button", { name: /Add service/ }) !== null).toBe(part === "Services");
  });

  it("links each part to its own address", () => {
    render(<PeopleView />);
    expect(row().map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Services", "/admin"],
      ["People", "/admin/people"],
      ["Permissions", "/admin/permissions"],
      ["Activity", "/admin/activity"],
      ["Visibility", "/admin/visibility"],
      ["Plex", "/admin/plex"],
    ]);
  });

  it("leaves Plex out until it has a key", () => {
    data.allServices = [{ id: "plex", hasSecret: false }];
    render(<PeopleView />);
    expect(row().map((a) => a.textContent)).not.toContain("Plex");
  });
});
