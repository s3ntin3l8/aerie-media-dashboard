import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import React from "react";

// ── Hoisted stubs ─────────────────────────────────────────────────────────────
const mockSetVisibility = vi.hoisted(() => vi.fn(async () => {}));
const mockRefresh = vi.hoisted(() => vi.fn());

vi.mock("@/app/(portal)/admin/actions", () => ({
  setVisibility: mockSetVisibility,
}));
vi.mock("@/components/portal/DataProvider", () => ({
  useData: vi.fn(),
  useRefresh: () => mockRefresh,
}));
vi.mock("@/components/portal/PortalProvider", () => ({
  usePortal: () => ({ user: { id: "u1", name: "Ada", email: "a@x" } }),
}));
vi.mock("@/components/ServiceLogo", () => ({
  ServiceLogo: ({ service }: { service: { name: string } }) => (
    <span data-testid={`logo-${service.name}`} />
  ),
}));

import { useData } from "@/components/portal/DataProvider";
import { AdminVisibility } from "@/components/views/admin/AdminVisibility";

const SERVICE = { id: "sonarr", name: "Sonarr", cat: "automation", icon: "dns", host: "s.test", scheme: "https", status: "up" as const, uptime: 99, ms: 5, beats: [], active: true, embeddable: false, keepAlive: false };
const GROUP = { name: "admins", label: "Admins" };

const SNAP_VIS = {
  allServices: [SERVICE],
  groups: [GROUP],
  visibility: [{ serviceId: "sonarr", groupName: "admins", visible: true }],
};

beforeEach(() => {
  vi.clearAllMocks();
});

// ── AdminVisibility (desktop) ──────────────────────────────────────────────────

describe("AdminVisibility — desktop", () => {
  beforeEach(() => {
    vi.mocked(useData).mockReturnValue(SNAP_VIS as never);
  });

  it("renders service and group header", () => {
    render(<AdminVisibility isMobile={false} />);
    expect(screen.getByText("Sonarr")).toBeInTheDocument();
    expect(screen.getByText("admins")).toBeInTheDocument();
  });

  it("shows visibility toggles for each service×group pair", () => {
    render(<AdminVisibility isMobile={false} />);
    expect(screen.getByLabelText("Sonarr visible to admins")).toBeInTheDocument();
  });

  it("calls setVisibility and optimistically updates when a toggle is clicked", async () => {
    render(<AdminVisibility isMobile={false} />);
    fireEvent.click(screen.getByLabelText("Sonarr visible to admins"));
    await waitFor(() => expect(mockSetVisibility).toHaveBeenCalledWith("sonarr", "admins", false));
  });

  it("renders with empty visibility state when no saved visibility rows", () => {
    vi.mocked(useData).mockReturnValue({ ...SNAP_VIS, visibility: [] } as never);
    render(<AdminVisibility isMobile={false} />);
    expect(screen.getByLabelText("Sonarr visible to admins")).toBeInTheDocument();
  });
});

// ── AdminVisibility (mobile) ──────────────────────────────────────────────────

describe("AdminVisibility — mobile", () => {
  beforeEach(() => {
    vi.mocked(useData).mockReturnValue(SNAP_VIS as never);
  });

  it("renders mobile card layout with service name and group toggle", () => {
    render(<AdminVisibility isMobile={true} />);
    expect(screen.getByText("Sonarr")).toBeInTheDocument();
    // Mobile aria-label includes the on/off state
    expect(screen.getByLabelText("Sonarr visible to admins: on")).toBeInTheDocument();
  });

  it("calls setVisibility on toggle click in mobile layout", async () => {
    render(<AdminVisibility isMobile={true} />);
    fireEvent.click(screen.getByLabelText("Sonarr visible to admins: on"));
    await waitFor(() => expect(mockSetVisibility).toHaveBeenCalledWith("sonarr", "admins", false));
  });
});
