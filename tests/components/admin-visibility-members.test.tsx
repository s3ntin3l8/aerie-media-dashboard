import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import React from "react";

// ── Hoisted stubs ─────────────────────────────────────────────────────────────
const mockSetUserOverseerrQuota = vi.hoisted(() => vi.fn(async () => {}));
const mockRefresh = vi.hoisted(() => vi.fn());

vi.mock("@/app/(portal)/admin/actions", () => ({
  setUserOverseerrQuota: mockSetUserOverseerrQuota,
  getApprovalChoices: () => new Promise(() => {}),
  setAutoApprove: vi.fn(),
}));
vi.mock("@/components/portal/DataProvider", () => ({
  useData: vi.fn(),
  useRefresh: () => mockRefresh,
}));
vi.mock("@/components/portal/PortalProvider", () => ({
  usePortal: () => ({ user: { id: "u1", name: "Ada", email: "a@x" } }),
}));

import { useData } from "@/components/portal/DataProvider";
import { AdminMembers } from "@/components/views/admin/AdminMembers";

const USER_ADMIN = {
  id: "u1", name: "Ada", email: "ada@x.com", role: "admin" as const,
  groups: ["admins"], linked: true, avatar: undefined,
  movieQuota: { limit: 10, days: 7, used: 2, restricted: false },
  tvQuota: { limit: null, days: 7, used: 0, restricted: false },
};
const USER_MEMBER = {
  id: "u2", name: "Bob", email: "bob@x.com", role: "user" as const,
  groups: [], linked: false, avatar: undefined,
  movieQuota: null, tvQuota: null,
};

const SNAP_MEMBERS = { users: [USER_ADMIN, USER_MEMBER] };

beforeEach(() => {
  vi.clearAllMocks();
});

// ── AdminMembers ──────────────────────────────────────────────────────────────

describe("AdminMembers", () => {
  beforeEach(() => {
    vi.mocked(useData).mockReturnValue(SNAP_MEMBERS as never);
  });

  it("renders both users with their names and emails", () => {
    render(<AdminMembers isMobile={false} />);
    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(screen.getByText("ada@x.com")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.getByText("bob@x.com")).toBeInTheDocument();
  });

  it("renders an Admin pill for the admin user", () => {
    render(<AdminMembers isMobile={false} />);
    expect(screen.getByText("Admin")).toBeInTheDocument();
  });

  it("shows 'linked' status for the linked user", () => {
    render(<AdminMembers isMobile={false} />);
    expect(screen.getByText("linked")).toBeInTheDocument();
  });

  it("shows 'unlinked' status for unlinked user", () => {
    render(<AdminMembers isMobile={false} />);
    expect(screen.getByText("unlinked")).toBeInTheDocument();
  });

  it("shows group chip for the admin user", () => {
    render(<AdminMembers isMobile={false} />);
    expect(screen.getByText("admins")).toBeInTheDocument();
  });

  it("shows TV as unlimited (∞) when tvQuota.limit is null", () => {
    render(<AdminMembers isMobile={false} />);
    // The quota row shows "used/∞" — check that "∞" appears
    expect(screen.getAllByText(/∞/)[0]).toBeInTheDocument();
  });

  it("renders movie quota with correct used/limit display", () => {
    render(<AdminMembers isMobile={false} />);
    // movieQuota: used=2, limit=10 → "2/10"
    expect(screen.getByText("2/10")).toBeInTheDocument();
  });

  it("calls setUserOverseerrQuota and refresh when unlimited checkbox is toggled", async () => {
    render(<AdminMembers isMobile={false} />);
    // Find the movie unlimited checkbox (the first ∞ checkbox for Ada)
    const unlimCheckboxes = screen.getAllByRole("checkbox");
    // First checkbox is movie unlimited (currently false because limit=10)
    fireEvent.click(unlimCheckboxes[0]);
    await waitFor(() =>
      expect(mockSetUserOverseerrQuota).toHaveBeenCalledWith("u1", expect.objectContaining({ movieQuotaLimit: null }))
    );
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  });
});
