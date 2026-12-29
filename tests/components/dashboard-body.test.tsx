import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import { NO_LEVELS } from "@/lib/auth/sections";

// DashboardBody is pure wiring: it hands a DashboardApi to the GridDashboard and the four
// dashboard modals. We stub the grid + modals so each test asserts the *contract* — which api
// method fires for which modal callback, and that RequestModal.onSubmit threads through
// submitRequest + a data refresh, and UpcomingDetailModal.onOpenService builds the route.

const push = vi.fn();
const refresh = vi.fn();
const levels = vi.hoisted(() => ({ requests: "write" as "write" | "read" }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useRefresh: () => refresh }));
vi.mock("@/components/requests/DeclineDialog", () => ({ DeclineDialog: ({ target }: { target: { title: string } }) => <div data-testid="decline">{target.title}</div> }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: { ...NO_LEVELS, requests: levels.requests } }) }));

vi.mock("@/components/portal/GridDashboard", () => ({
  GridDashboard: (p: { forceStacked?: boolean }) => <div data-testid="grid" data-force={String(!!p.forceStacked)} />,
}));
vi.mock("@/components/modals/AddWidgetModal", () => ({
  AddWidgetModal: ({ open, onClose, onAdd, role, layout }: { open: boolean; onClose: () => void; onAdd: (t: string) => void; role: string; layout: unknown[] }) =>
    open ? (
      <div data-testid="add">
        <span data-testid="add-role">{role}</span>
        <span data-testid="add-count">{layout.length}</span>
        <button onClick={() => onAdd("clock")}>add-widget</button>
        <button onClick={onClose}>close-add</button>
      </div>
    ) : null,
}));
vi.mock("@/components/modals/CardSettingsModal", () => ({
  CardSettingsModal: ({ open, tile, onClose, onSave }: { open: boolean; tile?: { uid: string }; onClose: () => void; onSave: (uid: string, s: Record<string, unknown>) => void }) =>
    open ? (
      <div data-testid="cfg">
        <span data-testid="cfg-tile">{tile?.uid ?? "none"}</span>
        <button onClick={() => onSave("s-0", { limit: 5 })}>save-cfg</button>
        <button onClick={onClose}>close-cfg</button>
      </div>
    ) : null,
}));
vi.mock("@/components/requests/RequestDialog", () => ({
  RequestDialog: ({ target, onSent, onClose }: { target: { tmdbId: number }; onSent: () => void; onClose: () => void }) => (
    <div data-testid="ask">
      <span data-testid="ask-id">{target.tmdbId}</span>
      <button onClick={onSent}>sent</button>
      <button onClick={onClose}>close-req</button>
    </div>
  ),
}));
vi.mock("@/components/modals/RequestModal", () => ({
  RequestModal: ({ onClose }: { onClose: () => void }) => (
    <div data-testid="look">
      <button onClick={onClose}>close-look</button>
    </div>
  ),
}));
vi.mock("@/components/modals/UpcomingDetailModal", () => ({
  UpcomingDetailModal: ({ onClose, onOpenService }: { onClose: () => void; onOpenService: (svc: string, at?: string) => void }) => (
    <div data-testid="up">
      <button onClick={() => onOpenService("plex", "abc def")}>open-at</button>
      <button onClick={() => onOpenService("plex")}>open-noat</button>
      <button onClick={onClose}>close-up</button>
    </div>
  ),
}));

import { DashboardBody } from "@/components/portal/DashboardBody";
import type { DashboardApi } from "@/components/portal/useDashboard";

function makeApi(over: Partial<DashboardApi> = {}): DashboardApi {
  return {
    role: "admin",
    layout: [{ uid: "s-0", type: "status", x: 0, y: 0, w: 4, h: 4 }],
    overlay: undefined,
    setLayout: vi.fn(),
    removeWidget: vi.fn(),
    addWidget: vi.fn(),
    resetLayout: vi.fn(),
    updateSettings: vi.fn(),
    mobileReorder: vi.fn(),
    mobileHide: vi.fn(),
    mobileShow: vi.fn(),
    renderWidget: vi.fn(() => null),
    openService: vi.fn(),
    editing: false,
    toggleEdit: vi.fn(),
    addOpen: false,
    setAddOpen: vi.fn(),
    configUid: null,
    setConfigUid: vi.fn(),
    reqPick: null,
    setReqPick: vi.fn(),
    upcomingPick: null,
    setUpcomingPick: vi.fn(),
    decisions: { decide: vi.fn(), declining: null, setDeclining: vi.fn(), busy: null, toast: null },
    ...over,
  };
}

beforeEach(() => {
  push.mockClear();
  refresh.mockClear();
  levels.requests = "write";
});

describe("DashboardBody", () => {
  it("passes forceStacked through to the grid", () => {
    render(<DashboardBody api={makeApi()} forceStacked />);
    expect(screen.getByTestId("grid")).toHaveAttribute("data-force", "true");
  });

  it("defaults forceStacked off (desktop)", () => {
    render(<DashboardBody api={makeApi()} />);
    expect(screen.getByTestId("grid")).toHaveAttribute("data-force", "false");
  });

  it("wires the Add-widget modal (role/layout in, onAdd + onClose out)", () => {
    const api = makeApi({ addOpen: true });
    render(<DashboardBody api={api} />);
    expect(screen.getByTestId("add-role")).toHaveTextContent("admin");
    expect(screen.getByTestId("add-count")).toHaveTextContent("1");
    fireEvent.click(screen.getByText("add-widget"));
    expect(api.addWidget).toHaveBeenCalledWith("clock");
    fireEvent.click(screen.getByText("close-add"));
    expect(api.setAddOpen).toHaveBeenCalledWith(false);
  });

  it("wires Card settings: onSave applies settings then closes", () => {
    const api = makeApi({ configUid: "s-0" });
    render(<DashboardBody api={api} />);
    expect(screen.getByTestId("cfg-tile")).toHaveTextContent("s-0");
    fireEvent.click(screen.getByText("save-cfg"));
    expect(api.updateSettings).toHaveBeenCalledWith("s-0", { limit: 5 });
    expect(api.setConfigUid).toHaveBeenCalledWith(null);
    fireEvent.click(screen.getByText("close-cfg"));
    expect(api.setConfigUid).toHaveBeenCalledWith(null);
  });

  it("asks for a title nobody asked for yet, and refreshes once it is sent", () => {
    const api = makeApi({ reqPick: { id: "7", state: null } as never });
    render(<DashboardBody api={api} />);
    expect(screen.getByTestId("ask-id")).toHaveTextContent("7");
    fireEvent.click(screen.getByText("sent"));
    expect(refresh).toHaveBeenCalled();
    fireEvent.click(screen.getByText("close-req"));
    expect(api.setReqPick).toHaveBeenCalledWith(null);
  });

  it.each([
    ["a title that is already there", "available", "write" as const],
    ["someone without `requests` write", null, "read" as const],
  ])("only shows %s", (_name, state, level) => {
    levels.requests = level;
    const api = makeApi({ reqPick: { id: "7", state } as never });
    render(<DashboardBody api={api} />);
    expect(screen.getByTestId("look")).toBeInTheDocument();
    expect(screen.queryByTestId("ask")).toBeNull();
    fireEvent.click(screen.getByText("close-look"));
    expect(api.setReqPick).toHaveBeenCalledWith(null);
  });

  it("asks why when the panel declines, and says how it went", () => {
    render(<DashboardBody api={makeApi({ decisions: { decide: vi.fn(), declining: { id: "os-1", title: "Dune" }, setDeclining: vi.fn(), busy: null, toast: "Request approved" } })} />);
    expect(screen.getByTestId("decline")).toHaveTextContent("Dune");
    expect(screen.getByText("Request approved")).toBeInTheDocument();
  });

  it("opens a service from the upcoming modal, with and without a timestamp", () => {
    const api = makeApi({ upcomingPick: { id: "u1" } as never });
    render(<DashboardBody api={api} />);
    fireEvent.click(screen.getByText("open-at"));
    expect(push).toHaveBeenCalledWith("/s/plex?at=abc%20def");
    expect(api.setUpcomingPick).toHaveBeenCalledWith(null);
    fireEvent.click(screen.getByText("open-noat"));
    expect(push).toHaveBeenCalledWith("/s/plex");
    fireEvent.click(screen.getByText("close-up"));
    expect(api.setUpcomingPick).toHaveBeenCalledWith(null);
  });
});
