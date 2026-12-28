import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";

// /dashboard: admins only, with the layout they had saved.
const notFound = vi.hoisted(() => vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
}));
vi.mock("next/navigation", () => ({ notFound, useRouter: () => ({ push: vi.fn() }), usePathname: () => "/dashboard" }));
const session = vi.hoisted(() => ({ role: "admin" }));
vi.mock("@/lib/session", () => ({ getSessionUser: async () => ({ role: session.role }) }));
const portal = vi.hoisted(() => ({
  role: "admin",
  realRole: "admin",
  user: { id: "u", name: "Ada", role: "admin" },
  levels: {},
  theme: "dark",
  initialDashboards: { admin: [{ uid: "mine-1", type: "clock", x: 0, y: 0, w: 4, h: 4 }], user: [], mobile: {} },
  setPaletteOpen: vi.fn(),
  setModalOpen: vi.fn(),
}));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => portal }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => ({ services: [], nowPlaying: [], plays24h: [], users: [] }), useRefresh: () => vi.fn() }));
vi.mock("@/app/(portal)/admin/actions", () => ({ setQueueSource: vi.fn() }));
vi.mock("@/app/(portal)/actions", () => ({ setDashboardsAction: vi.fn() }));
vi.mock("@/app/(portal)/requests/actions", () => ({ resolveDiscoverItem: vi.fn(), submitRequest: vi.fn(), reviewRequest: vi.fn() }));
vi.mock("@/components/portal/DashboardBody", () => ({
  DashboardBody: ({ api }: { api: { layout: { uid: string }[] } }) => <div data-testid="tiles">{api.layout.map((t) => t.uid).join()}</div>,
}));

import DashboardPage from "@/app/(portal)/dashboard/page";
import { AccountMenu } from "@/components/portal/AccountMenu";

beforeEach(() => {
  session.role = "admin";
  portal.role = "admin";
  portal.realRole = "admin";
});

describe("/dashboard", () => {
  it("shows an admin their saved layout", async () => {
    render(await DashboardPage());
    expect(screen.getByTestId("tiles")).toHaveTextContent("mine-1");
  });

  it("is a page that doesn't exist for anyone else", async () => {
    session.role = "user";
    await expect(DashboardPage()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it.each([false, true])("is linked from the account menu for admins (phone: %s)", (phone) => {
    render(<AccountMenu phone={phone} />);
    fireEvent.click(screen.getByRole("button", { name: /^Account/ }));
    expect(screen.getByRole("menuitem", { name: /Dashboard$/ })).toHaveAttribute("href", "/dashboard");
  });

  it("is not in a friend's menu", () => {
    portal.role = "user";
    portal.realRole = "user";
    render(<AccountMenu />);
    fireEvent.click(screen.getByRole("button", { name: /^Account/ }));
    expect(screen.queryByRole("menuitem", { name: /Dashboard$/ })).toBeNull();
  });
});

describe("watchlist widget", () => {
  it("reads the signed-in person's own list from its route", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{ id: "1", title: "My Pick", kind: "movie", year: 2025, rating: 0, state: null, overview: "" }]))));
    const { DiscoverFeedPanel } = await import("@/components/panels/discover");
    render(<DiscoverFeedPanel feed="watchlist" />);
    expect(await screen.findByTitle("My Pick")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith("/api/discover/watchlist", expect.anything());
    vi.unstubAllGlobals();
  });
});
