import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import React from "react";

// Each Admin address has its own view: a row of links between the parts, a large heading and
// the part's content (stubbed here, each has its own tests).
vi.mock("@/components/portal/DataProvider", () => ({
  useData: () => ({ allServices: [{ id: "plex", hasSecret: true }], groups: [], visibility: [], adminGroup: "admins" }), useSnapshot: (pick: (s: unknown) => unknown) => pick({ allServices: [{ id: "plex", hasSecret: true }], groups: [], visibility: [], adminGroup: "admins" }),
  useRefresh: () => vi.fn(),
  usePatchData: () => vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ toggleRole: vi.fn(), user: { id: "u1", role: "admin" }, keptAliveIds: [], setModalOpen: vi.fn() }) }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => false }));
vi.mock("@/app/(portal)/admin/account-actions", () => ({ setWatchAccounts: vi.fn() }));
vi.mock("@/app/(portal)/admin/actions", () => ({}));
vi.mock("@/components/views/admin/AdminServices", () => ({
  AdminServices: () => <div>services content</div>,
  AddService: ({ label }: { label: string }) => React.createElement("a", { href: "/admin/services/new" }, label),
}));
vi.mock("@/components/views/admin/AdminMembers", () => ({ AdminMembers: () => <div>members content</div> }));
vi.mock("@/components/views/admin/AdminPermissions", () => ({ AdminPermissions: () => <div>permissions content</div> }));
// One part is real, so the wiring between a view and its part is exercised too.
vi.mock("@/app/(portal)/admin/operations-actions", () => ({ getOperations: vi.fn(async () => ({ entries: [], more: false, people: [], services: [] })) }));

import { ServicesView } from "@/components/views/admin/ServicesView";
import { PeopleView } from "@/components/views/admin/PeopleView";
import { PermissionsView } from "@/components/views/admin/PermissionsView";
import { ActivityView } from "@/components/views/admin/ActivityView";

const row = () => within(screen.getByRole("navigation", { name: "Admin" })).getAllByRole("link");

describe("Admin parts", () => {
  it.each([
    ["Services", ServicesView, "No service is checked.", "services content"],
    ["People", PeopleView, "Whose requests need an OK?", "members content"],
    ["Permissions", PermissionsView, "Who can do what", "permissions content"],
    ["Activity", ActivityView, "What people changed", "Nothing has been changed from Aerie yet."],
  ])("%s shows its heading and content, and marks its link", async (part, View, heading, content) => {
    render(<View />);
    expect(screen.getByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
    expect(await screen.findByText(content)).toBeInTheDocument();
    expect(row().filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.textContent)).toEqual([part]);
    expect(screen.queryByRole("link", { name: /Add a service/ }) !== null).toBe(part === "Services");
  });

  it("links each part to its own address", () => {
    render(<PeopleView />);
    expect(row().map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Services", "/admin"],
      ["People", "/admin/people"],
      ["Permissions", "/admin/permissions"],
      ["Activity", "/admin/activity"],
    ]);
  });
});
