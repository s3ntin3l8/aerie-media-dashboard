import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import React from "react";

// Hoisted holders the vi.mock factories can read.
const mobile = vi.hoisted(() => ({ value: false }));
const query = vi.hoisted(() => ({ value: "" }));
const actions = vi.hoisted(() => ({
  setVisibility: vi.fn(),
  upsertService: vi.fn(),
  setServiceSecret: vi.fn(),
  setServiceActive: vi.fn(),
  setServiceKeepAlive: vi.fn(),
  deleteService: vi.fn(),
  serviceExists: vi.fn(),
  detectServiceVersion: vi.fn(),
  probeServiceVersion: vi.fn(),
  testStoredConnection: vi.fn(),
  setUserOverseerrQuota: vi.fn(),
}));

vi.mock("@/app/(portal)/admin/operations-actions", () => ({ getOperations: vi.fn(async () => []) }));
vi.mock("@/app/(portal)/admin/permission-actions", () => ({ getPermissions: vi.fn(async () => ({ adminGroup: { name: "admins", label: "Admins" }, groups: [], fallbackGroup: null })), setSectionLevel: vi.fn(), addGroup: vi.fn(), removeGroup: vi.fn(), setFallbackGroup: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(query.value) }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => mobile.value }));
vi.mock("@/app/(portal)/admin/actions", () => actions);
vi.mock("@/app/(portal)/admin/plex-actions", () => ({ getPlexPanelData: vi.fn(async () => ({ configured: false, hasToken: false, sections: [], tasks: [] })), scanSectionAction: vi.fn(), analyzeSectionAction: vi.fn(), emptyTrashAction: vi.fn(), cleanBundlesAction: vi.fn(), optimizeDbAction: vi.fn(), runButlerTaskAction: vi.fn() }));
vi.mock("@/components/portal/DataProvider", () => ({
  useData: vi.fn(),
  useRefresh: () => vi.fn(),
  usePatchData: () => vi.fn(),
}));
vi.mock("@/components/portal/PortalProvider", () => ({
  usePortal: () => ({
    favorites: [],
    toggleFavorite: vi.fn(),
    user: { id: "u1", name: "Admin", email: "a@b.c", role: "admin" },
    role: "admin",
    oidc: false,
    setModalOpen: vi.fn(),
    modalOpen: false,
    paletteOpen: false,
    setPaletteOpen: vi.fn(),
    keptAliveIds: [],
  }),
}));

import { useData } from "@/components/portal/DataProvider";
import { Admin } from "@/components/views/Admin";

const mkSvc = (over: Record<string, unknown> = {}) => ({
  id: "svc",
  name: "Svc",
  cat: "automation",
  icon: "dns",
  host: "svc.test",
  scheme: "https",
  embeddable: true,
  active: true,
  keepAlive: false,
  hasSecret: false,
  version: "1",
  status: "up",
  uptime: 99.9,
  ms: 5,
  beats: [],
  note: "",
  ...over,
});

// Three services that differ along every newly-sortable axis. Category labels sort
// alphabetically: Automation < Infra < Monitoring.
const alpha = mkSvc({ id: "alpha", name: "Alpha", cat: "monitor", active: true, keepAlive: true, hasSecret: true });
const bravo = mkSvc({ id: "bravo", name: "Bravo", cat: "automation", active: false, keepAlive: false, hasSecret: false });
const charlie = mkSvc({ id: "charlie", name: "Charlie", cat: "infra", active: true, keepAlive: false, hasSecret: true, embeddable: false });

const seedData = (services: unknown[]) =>
  vi.mocked(useData).mockReturnValue({
    services,
    allServices: services,
    groups: [],
    visibility: [],
    adminGroup: "admins",
    users: [],
  } as never);

// Names render once per row/card, so getAllByText returns them in document order.
const order = () => screen.getAllByText(/^(Alpha|Bravo|Charlie)$/).map((e) => e.textContent);
const clickHeader = (label: string) => fireEvent.click(screen.getByText(label).closest("button")!);

beforeEach(() => {
  mobile.value = false;
  vi.clearAllMocks();
  global.fetch = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve([]) }) as never;
});
afterEach(() => vi.unstubAllGlobals());

describe("Admin — desktop column sorting", () => {
  beforeEach(() => seedData([alpha, bravo, charlie]));

  it("wraps the body in the readable (capped) content tier, not the wide one (#101)", () => {
    const { container } = render(<Admin />);
    // Admin is forms + tables: it stays capped for legibility rather than going fluid.
    expect(container.querySelector(".aerie-page-pad.aerie-page-pad--readable")).not.toBeNull();
    expect(container.querySelector(".aerie-page-pad--wide")).toBeNull();
  });

  it("defaults to name A→Z", () => {
    render(<Admin />);
    expect(order()).toEqual(["Alpha", "Bravo", "Charlie"]);
  });

  it("sorts by Category label, toggling asc/desc on repeat clicks", () => {
    render(<Admin />);
    clickHeader("Category"); // asc: Automation, Infra, Monitoring
    expect(order()).toEqual(["Bravo", "Charlie", "Alpha"]);
    clickHeader("Category"); // desc
    expect(order()).toEqual(["Alpha", "Charlie", "Bravo"]);
  });

  it("sorts the boolean columns (Active / Keep / API key) true-first on first click", () => {
    render(<Admin />);
    // Active: Alpha + Charlie active, Bravo not.
    clickHeader("Active");
    expect(order()).toEqual(["Alpha", "Charlie", "Bravo"]);
    // Keep: only Alpha kept alive.
    clickHeader("Keep");
    expect(order()[0]).toBe("Alpha");
    // API key: Alpha + Charlie have a stored secret, Bravo does not.
    clickHeader("API key");
    expect(order()).toEqual(["Alpha", "Charlie", "Bravo"]);
  });
});

describe("Admin — table semantics (2026-10 audit)", () => {
  beforeEach(() => {
    mobile.value = false;
    seedData([alpha, bravo, charlie]);
  });
  // The sort icon's ligature text is part of the name ("Service expand_less"), so match the label as a prefix.
  const header = (name: string) => screen.getByRole("columnheader", { name: new RegExp(`^${name}`) });

  it("exposes table, row, columnheader and cell roles", () => {
    render(<Admin />);
    const table = screen.getByRole("table", { name: "Services" });
    expect(within(table).getAllByRole("columnheader")).toHaveLength(9);
    // header row + one row per service, nine cells in each body row
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(4);
    for (const row of rows.slice(1)) expect(within(row).getAllByRole("cell")).toHaveLength(9);
  });

  it("marks the sorted column with aria-sort and the rest none, after each click", () => {
    render(<Admin />);
    expect(header("Service")).toHaveAttribute("aria-sort", "ascending");
    expect(header("Category")).toHaveAttribute("aria-sort", "none");
    clickHeader("Category");
    expect(header("Category")).toHaveAttribute("aria-sort", "ascending");
    expect(header("Service")).toHaveAttribute("aria-sort", "none");
    clickHeader("Category");
    expect(header("Category")).toHaveAttribute("aria-sort", "descending");
  });

  it("leaves the unsortable columns without aria-sort", () => {
    render(<Admin />);
    expect(header("Proxy & access")).not.toHaveAttribute("aria-sort");
    expect(header("Actions")).not.toHaveAttribute("aria-sort");
  });
});

describe("Admin — mobile sort select", () => {
  it("exposes and applies the new Category sort option", () => {
    mobile.value = true;
    seedData([alpha, bravo, charlie]);
    render(<Admin />);

    fireEvent.change(screen.getByRole("combobox", { name: "Sort services" }), { target: { value: "cat:asc" } });
    expect(order()).toEqual(["Bravo", "Charlie", "Alpha"]);
  });
});

describe("Admin — toggles act on the service they name", () => {
  it.each([[false], [true]])("flips Active and Keep via the named buttons (mobile=%s)", (isMobile) => {
    mobile.value = isMobile;
    seedData([alpha]);
    render(<Admin />);
    fireEvent.click(screen.getByRole("button", { name: "Alpha active" }));
    expect(actions.setServiceActive).toHaveBeenCalledWith("alpha", false);
    fireEvent.click(screen.getByRole("button", { name: "Alpha keep alive" }));
    expect(actions.setServiceKeepAlive).toHaveBeenCalledWith("alpha", false);
  });
});

describe("Admin — accessible names (2026-10 audit)", () => {
  it("names the toggles on the mobile cards too", () => {
    mobile.value = true;
    seedData([alpha]);
    render(<Admin />);
    expect(screen.getByRole("button", { name: "Alpha active", pressed: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Alpha keep alive", pressed: true })).toBeTruthy();
  });

  it("names each row's Active / Keep toggles after the service", () => {
    mobile.value = false;
    seedData([alpha]);
    render(<Admin />);
    expect(screen.getByRole("button", { name: "Alpha active", pressed: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Alpha keep alive", pressed: true })).toBeTruthy();
  });

  it("gives inactive column headers an explicit colour, so they don't fall back to black button text", () => {
    mobile.value = false;
    seedData([alpha]);
    render(<Admin />);
    // Eyebrow's own colour must survive: a `color: undefined` style key would override it.
    expect((screen.getByText("Category") as HTMLElement).style.color).toBe("var(--on-surface-variant)");
  });
});

describe("Admin — AdminMetrics rendered inside Services tab", () => {
  const seedWithMetrics = (services: unknown[]) =>
    vi.mocked(useData).mockReturnValue({
      services,
      allServices: services,
      groups: [],
      visibility: [],
      adminGroup: "admins",
      users: [],
      prometheusConfigured: true,
      beszelConfigured: false,
      metricsSource: "prometheus",
      metrics: null,
      beszelSystemId: null,
    } as never);

  it("shows Metrics Source panel in the desktop Services tab without navigating to a separate tab", () => {
    mobile.value = false;
    seedWithMetrics([alpha]);
    render(<Admin />);
    expect(screen.getByText("Metrics Source")).toBeInTheDocument();
    expect(screen.getByText(/Active source/i)).toBeInTheDocument();
  });

  it("shows Metrics Source panel in the mobile Services view", () => {
    mobile.value = true;
    seedWithMetrics([alpha]);
    render(<Admin />);
    expect(screen.getByText("Metrics Source")).toBeInTheDocument();
    expect(screen.getByText(/Active source/i)).toBeInTheDocument();
  });
});

describe("Admin — mobile service card icon-only action buttons", () => {
  it("renders action buttons without label text on mobile", () => {
    mobile.value = true;
    vi.mocked(useData).mockReturnValue({
      services: [alpha],
      allServices: [alpha],
      groups: [],
      visibility: [],
      adminGroup: "admins",
      users: [],
      lokiConfigured: false,
      prometheusConfigured: false,
      beszelConfigured: false,
      metricsSource: "prometheus",
      metrics: null,
      beszelSystemId: null,
    } as never);
    render(<Admin />);
    // Labels that existed before the icon-only refactor should no longer be in the DOM.
    expect(screen.queryByText("Pin")).not.toBeInTheDocument();
    expect(screen.queryByText("Pinned")).not.toBeInTheDocument();
    expect(screen.queryByText("Open")).not.toBeInTheDocument();
    expect(screen.queryByText("Edit")).not.toBeInTheDocument();
    expect(screen.queryByText("Logs")).not.toBeInTheDocument();
    expect(screen.queryByText("Restart")).not.toBeInTheDocument();
    // Title attributes confirm the buttons are still present.
    expect(screen.getByTitle("Pin to rail")).toBeInTheDocument();
    expect(screen.getByTitle("Open")).toBeInTheDocument();
    expect(screen.getByTitle("Edit")).toBeInTheDocument();
  });
});

describe("Admin — Permissions tab", () => {
  beforeEach(() => seedData([alpha]));

  it("opens from ?tab= and from its tab button, ignoring an unknown id", async () => {
    query.value = "tab=permissions";
    const { unmount } = render(<Admin />);
    expect(await screen.findByRole("heading", { name: "Who can do what" })).toBeTruthy();
    unmount();
    query.value = "tab=bogus";
    render(<Admin />);
    expect(screen.queryByRole("heading", { name: "Who can do what" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Permissions/ }));
    expect(await screen.findByRole("heading", { name: "Who can do what" })).toBeTruthy();
    expect(window.location.search).toBe("?tab=permissions");
    fireEvent.click(screen.getByRole("button", { name: /Operations/ }));
    expect(window.location.search).toBe("?tab=operations");
  });
});
