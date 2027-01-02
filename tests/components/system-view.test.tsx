import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, waitFor, act } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import type { NodeMetrics } from "@/lib/integrations/clients";

const actions = vi.hoisted(() => ({
  restartServiceContainer: vi.fn(async () => undefined),
  setMetricsSource: vi.fn(async () => {}),
  setPrometheusInstance: vi.fn(async () => {}),
  setBeszelSystem: vi.fn(async () => {}),
}));
vi.mock("@/app/(portal)/admin/actions", () => actions);
vi.mock("@/app/(portal)/system/actions", () => ({ dismissProblem: vi.fn(), restoreProblem: vi.fn() }));
vi.mock("@/app/(portal)/announcements/actions", () => ({ createAnnouncement: vi.fn(), updateAnnouncement: vi.fn(), endAnnouncement: vi.fn(), hideAnnouncement: vi.fn() }));
const phone = vi.hoisted(() => ({ value: false }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => phone.value }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/system" }));
const data = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data.value, useSnapshot: (pick: (s: unknown) => unknown) => pick(data.value), useSnapshotTime: () => 0, useRefresh: () => refresh }));
const portal = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => portal.value }));

import { SystemView } from "@/components/views/system/SystemView";
import { originFor } from "@/lib/embed/origin";
import { CHANGING } from "@/lib/offline/guard";

const TB = 1_099_511_627_776;
const up = new Array(30).fill(1);
const down = [...new Array(25).fill(1), 0, 0, 0, 0, 0];
const svc = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: id.charAt(0).toUpperCase() + id.slice(1), cat: "automation", icon: "dns", host: `${id}.test`, scheme: "https",
  status: "up", uptime: 99.98, uptime24h: 99.96, ms: 12, beats: up, version: "v4.0", note: `${id} note`, active: true,
  embeddable: false, keepAlive: false, ...over,
});

const metrics: NodeMetrics = {
  instance: "node-a", cpuPct: 34.2, cpuHistory: [30, 34],
  memUsedBytes: 8e9, memTotalBytes: 16e9, memHistory: [7e9, 8e9],
  netOutBps: 48e6, netHistory: [3e6, 4e6], netInBps: 2.2e6, netInHistory: [1e6, 2e6],
  diskUsedBytes: null, diskTotalBytes: null, diskHistory: [],
  sysLoad: 1.2, sysLoadHistory: [1], load5: 2.1, load15: 0.9,
  uptimeSec: 12 * 86400, swapUsedBytes: 1e9, swapTotalBytes: 8e9,
  filesystems: [{ mount: "/data", usedBytes: 16.4 * TB, totalBytes: 18 * TB }],
};

const world = () => ({
  services: [
    svc("plex", { cat: "stream", route: { forwardAuth: true, middlewares: ["authentik"], serverStatus: "up", status: "enabled", tls: true } }),
    svc("radarr", { canRestart: true, beats: down, status: "down", embeddable: true }),
    svc("grafana", { cat: "monitor", status: "unknown", beats: new Array(30).fill(-1), version: "" }),
  ],
  visibility: [], metrics, storage: [], arrHealth: [], metricsSource: "prometheus",
  prometheusConfigured: true, beszelConfigured: true, beszelSystemId: null, lokiConfigured: true,
  nowPlaying: [{ id: "1", user: "Milo", title: "Dune", kind: "movie", dur: 0, pos: 0, device: "TV" }],
  bandwidth: { totalMbps: 48, wanMbps: 20 },
});

const admin = (over: Record<string, unknown> = {}) => ({
  role: "admin", levels: ADMIN_LEVELS, user: { id: "u1", name: "Ada" }, oidc: true,
  favorites: [], toggleFavorite: vi.fn(), keptAliveIds: [], setModalOpen: vi.fn(), ...over,
});

beforeEach(() => {
  phone.value = false;
  data.value = world();
  portal.value = admin();
  vi.clearAllMocks();
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => [] })));
});
afterEach(() => vi.unstubAllGlobals());

const heading = () => screen.getByRole("heading", { level: 1 });
const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);

describe("System on desktop", () => {
  it("says when a disk will be full, under that disk", () => {
    data.value = { ...world(), diskForecasts: [{ name: "/data", text: "Full in about 3 months at the current pace" }] };
    render(<SystemView />);
    expect(screen.getAllByText("Full in about 3 months at the current pace")).toHaveLength(1);
  });

  it("starts with what needs attention, then the running count", () => {
    render(<SystemView />);
    expect(heading()).toHaveTextContent("Two things need you.");
    expect(screen.getByRole("heading", { name: "Radarr isn’t responding" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "/data is 91% full" })).toBeInTheDocument();
    expect(screen.getByText(/1 of 2 services running/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Who's watching" })).toHaveAttribute("href", "/streams");
    expect(screen.queryByText(/people watching/)).toBeNull();
  });

  it("says everything works when nothing is wrong", () => {
    data.value = { ...world(), services: [svc("plex")], metrics: null, nowPlaying: [] };
    render(<SystemView />);
    expect(heading()).toHaveTextContent("Everything works.");
    expect(screen.queryByRole("button", { name: "Restart" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Watching now" })).toBeNull();
  });

  it("shows no viewers to someone without `streams` read", () => {
    portal.value = admin({ role: "user", levels: { ...NO_LEVELS, system: "write" } });
    render(<SystemView />);
    expect(screen.queryByRole("heading", { name: "Watching now" })).toBeNull();
  });

  it("shows infrastructure services to a member with `system` write too", () => {
    portal.value = admin({ role: "user", user: { id: "u2", name: "Bo" }, levels: { ...NO_LEVELS, system: "write" } });
    data.value = { ...world(), services: [svc("traefik", { cat: "infra", beats: down })] };
    render(<SystemView />);
    expect(screen.getByRole("heading", { name: "Traefik isn’t responding" })).toBeInTheDocument();
  });

  it("lists the services with problems first, in words and figures", () => {
    render(<SystemView />);
    expect(rows().map((r) => within(r).getByRole("button").textContent)).toEqual(["RadarrAutomation", "PlexStreaming", "GrafanaMonitoring"]);
    expect(rows()[0]).toHaveTextContent("Not responding–99.9%");
    expect(rows()[1]).toHaveTextContent("Running12 ms99.9%");
    expect(rows()[2]).toHaveTextContent("Not monitored––");
    expect(within(rows()[0]).getByRole("img", { name: "5 of the last 30 checks failed" })).toBeInTheDocument();
    expect(within(rows()[2]).getByRole("img", { name: "No checks yet" })).toBeInTheDocument();
    expect(screen.getByText(/Average: 24 hours 99\.9% · 30 days 99\.9% · response 12 ms/)).toBeInTheDocument();
  });

  it("words a single failed check and a degraded service", () => {
    data.value = { ...world(), services: [svc("plex", { status: "down", beats: [1, 0] }), svc("radarr", { status: "degraded" })] };
    render(<SystemView />);
    expect(screen.getByText("Last check failed")).toBeInTheDocument();
    expect(screen.getByText("Unsteady")).toBeInTheDocument();
  });

  it("filters the services", () => {
    render(<SystemView />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Filter services" }), { target: { value: "ple" } });
    expect(rows()).toHaveLength(1);
    fireEvent.change(screen.getByRole("searchbox", { name: "Filter services" }), { target: { value: "nothing" } });
    expect(screen.getByText("No services match.")).toBeInTheDocument();
  });

  it("shows a chosen service's address, certificate, sign-in, uptime and version", () => {
    const toggle = vi.fn();
    portal.value = admin({ toggleFavorite: toggle });
    render(<SystemView />);
    const button = within(rows()[1]).getByRole("button");
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "plex.test" })).toHaveAttribute("href", "https://plex.test");
    for (const label of ["Certificate", "Sign-in", "Uptime", "Version"]) expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByText("99.98% over 30 days")).toBeInTheDocument();
    expect(screen.getByText("v4.0")).toBeInTheDocument();
    expect(screen.getByText(/forward-auth/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open" })).toHaveAttribute("href", "/s/plex");
    fireEvent.click(screen.getByRole("button", { name: "Pin" }));
    expect(toggle).toHaveBeenCalledWith("plex");
    fireEvent.click(button);
    expect(screen.queryByText("Certificate")).toBeNull();
  });

  it("restarts only after confirming", async () => {
    render(<SystemView />);
    fireEvent.click(screen.getByRole("button", { name: "Restart" }));
    const dialog = screen.getByRole("dialog", { name: "Restart Radarr?" });
    expect(actions.restartServiceContainer).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Restart" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Restart" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Restarting Radarr…"));
    expect(actions.restartServiceContainer).toHaveBeenCalledWith("radarr");
    expect(refresh).toHaveBeenCalled();
  });

  it("keeps Cancel and the logs usable without a connection, but not what changes something", () => {
    render(<SystemView />);
    expect(screen.getByRole("button", { name: "View logs" }).matches(CHANGING)).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Restart" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Cancel" }).matches(CHANGING)).toBe(false);
    expect(dialog.getByRole("button", { name: "Restart" }).matches(CHANGING)).toBe(true);
  });

  it("shows why a restart failed", async () => {
    actions.restartServiceContainer.mockRejectedValueOnce(new Error("No Portainer instance is configured"));
    render(<SystemView />);
    fireEvent.click(screen.getByRole("button", { name: "Restart" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Restart" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("No Portainer instance is configured"));
  });

  it("offers logs only where they can be read, and no restart without a container", async () => {
    render(<SystemView />);
    fireEvent.click(screen.getByRole("button", { name: "View logs" }));
    await act(async () => {});
    expect(screen.getByRole("dialog", { name: "Logs · Radarr" })).toBeInTheDocument();
  });

  it("has neither button without Loki and Portainer", () => {
    data.value = { ...world(), lokiConfigured: false, services: [svc("radarr", { beats: down })] };
    render(<SystemView />);
    expect(screen.getByRole("heading", { name: "Radarr isn’t responding" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Restart" })).toBeNull();
    expect(screen.queryByRole("button", { name: "View logs" })).toBeNull();
  });

  it("links a warning to its documentation", () => {
    data.value = { ...world(), arrHealth: [{ svc: "radarr", type: "warning", message: "Indexer slow", wikiUrl: "https://wiki.test/x" }] };
    render(<SystemView />);
    expect(screen.getByRole("link", { name: "How to fix it" })).toHaveAttribute("href", "https://wiki.test/x");
    // The icon says that it leaves Aerie.
    expect(screen.getByRole("link", { name: "How to fix it" })).toHaveTextContent("open_in_new");
  });

  describe("the way into the app from a card", () => {
    const warning = (source: string, svcId = "radarr") => ({ svc: svcId, type: "warning", source, message: `${source} says`, wikiUrl: "https://wiki.test/x" });

    beforeEach(() => window.sessionStorage.clear());

    it.each([
      ["UpdateCheck", "/system/updates"],
      ["IndexerStatusCheck", "/system/status"],
    ])("opens the page that deals with a %s warning", (source, page) => {
      data.value = { ...world(), services: [svc("radarr")], metrics: null, arrHealth: [warning(source)] };
      render(<SystemView />);
      const open = screen.getByRole("link", { name: "Open Radarr" });
      expect(open).toHaveAttribute("href", `/s/radarr?at=${encodeURIComponent(page)}`);
      expect(open).toHaveClass("btn-primary");
      expect(screen.getByRole("link", { name: "How to fix it" })).toHaveClass("btn-secondary");
    });

    it("opens an app whose pages aren't known at its start", () => {
      data.value = { ...world(), services: [svc("listenarr")], metrics: null, arrHealth: [warning("DiskCheck", "listenarr")] };
      render(<SystemView />);
      expect(screen.getByRole("link", { name: "Open Listenarr" })).toHaveAttribute("href", "/s/listenarr");
    });

    it("remembers System as the place to go back to", () => {
      window.history.pushState({}, "", "/system");
      data.value = { ...world(), services: [svc("radarr")], metrics: null, arrHealth: [warning("UpdateCheck")] };
      render(<SystemView />);
      fireEvent.click(screen.getByRole("link", { name: "Open Radarr" }));
      expect(originFor("radarr")).toEqual({ href: "/system", label: "System" });
    });

    it("offers none for a service the person can't see", () => {
      data.value = { ...world(), services: [svc("plex")], metrics: null, arrHealth: [warning("UpdateCheck")] };
      render(<SystemView />);
      expect(screen.getByRole("link", { name: "How to fix it" })).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /^Open / })).toBeNull();
    });

    it("comes second on the card of a service that isn't responding, after Restart", () => {
      render(<SystemView />);
      const card = within(screen.getByRole("heading", { name: "Radarr isn’t responding" }).closest("li")!);
      const restart = card.getByRole("button", { name: "Restart" });
      const open = card.getByRole("link", { name: "Open Radarr" });
      expect(restart.nextElementSibling).toBe(open);
      expect(open).toHaveAttribute("href", "/s/radarr");
      expect(open).toHaveClass("btn-secondary");
    });

    it("is not on the cards for a full disk or a refused key", () => {
      data.value = { ...world(), services: [svc("sonarr", { keyRefused: true })] };
      render(<SystemView />);
      expect(screen.getByRole("heading", { name: "/data is 91% full" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Sonarr refuses its key" })).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /^Open / })).toBeNull();
    });
  });

  it("shows the server's figures and sends an admin to Settings to change the source", () => {
    render(<SystemView />);
    const server = screen.getByRole("region", { name: "Server" });
    for (const text of ["34%", "of 14.9 GB", "Load 2.10 over 5 minutes · 0.90 over 15 · 1.20 now", "48.0 Mbps", "2.2 Mbps", "12d 0h", "16.4 TB of 18.0 TB used", "Swap"]) {
      expect(within(server).getByText(text, { exact: false })).toBeInTheDocument();
    }
    expect(within(server).getByText(/^Prometheus · node-a · /)).toBeInTheDocument();
    expect(within(server).getByRole("link", { name: "Change in Settings" })).toHaveAttribute("href", "/admin#server-figures");
    expect(within(server).queryByRole("combobox")).toBeNull();
    expect(within(server).queryByRole("button")).toBeNull();
  });

  it.each([
    ["prometheus", true, "Prometheus unreachable"],
    ["prometheus", false, "Prometheus not configured"],
    ["beszel", true, "Beszel unreachable"],
    ["beszel", false, "Beszel not configured"],
  ])("says so without figures (%s, configured: %s)", (source, configured, words) => {
    data.value = { ...world(), metrics: null, metricsSource: source, prometheusConfigured: configured, beszelConfigured: configured };
    render(<SystemView />);
    expect(screen.getByText(words, { exact: false })).toBeInTheDocument();
  });

  it("offers the link in the empty state too when no source is set up", () => {
    data.value = { ...world(), metrics: null, prometheusConfigured: false, beszelConfigured: false };
    render(<SystemView />);
    const links = within(screen.getByText(/Prometheus not configured/)).getAllByRole("link", { name: "Change in Settings" });
    expect(links[0]).toHaveAttribute("href", "/admin#server-figures");
  });

  it("has only the line's link when the source in use is unreachable", () => {
    data.value = { ...world(), metrics: null };
    render(<SystemView />);
    expect(screen.getAllByRole("link", { name: "Change in Settings" })).toHaveLength(1);
  });

  describe("for a member with `system` write", () => {
    const server = () => screen.getByRole("region", { name: "Server" });
    beforeEach(() => {
      portal.value = admin({ role: "user", levels: { ...NO_LEVELS, system: "write" } });
    });

    // null: the active source is hidden. "prometheus": nothing is set up, or it isn't in their list.
    it.each([null, "prometheus", "beszel"])("names no source they can't see (%s)", (source) => {
      const hidden = { ...world(), metricsSource: source, prometheusConfigured: false, beszelConfigured: false };
      data.value = { ...hidden, metrics: { ...metrics, instance: null } };
      const { unmount } = render(<SystemView />);
      expect(within(server()).getByText(/^Server figures · /)).toBeInTheDocument();
      expect(within(server()).getByText("34%")).toBeInTheDocument();
      expect(server()).not.toHaveTextContent(/prometheus|beszel|admin|all nodes/i);
      expect(within(server()).queryByRole("link", { name: "Change in Settings" })).toBeNull();
      unmount();

      data.value = { ...hidden, metrics: null };
      render(<SystemView />);
      expect(within(server()).getByText("The server’s figures aren’t available right now.")).toBeInTheDocument();
      expect(server()).not.toHaveTextContent(/prometheus|beszel|admin/i);
      expect(within(server()).queryByRole("link")).toBeNull();
    });

    it("names a source they can see, without the admin's settings", () => {
      data.value = { ...world(), metricsSource: "beszel", services: [svc("beszel", { cat: "monitor" })] };
      render(<SystemView />);
      expect(within(server()).getByText(/^Beszel · node-a · /)).toBeInTheDocument();
      expect(within(server()).queryByRole("button")).toBeNull();
      expect(within(server()).queryByRole("link", { name: "Change in Settings" })).toBeNull();
    });
  });

  it("is honest without any service", () => {
    data.value = { ...world(), services: [], metrics: null, nowPlaying: [] };
    render(<SystemView />);
    expect(heading()).toHaveTextContent("Can’t check right now.");
    expect(screen.getByText("No services yet. Add them in Settings.")).toBeInTheDocument();
    expect(screen.getByText(/No services are monitored/)).toBeInTheDocument();
  });
});

describe("System on a phone", () => {
  beforeEach(() => {
    phone.value = true;
  });

  it("shows the cards, who is watching, three figures and the services as a list", () => {
    const { container } = render(<SystemView />);
    expect(heading()).toHaveTextContent("Two things need you.");
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("heading", { name: "Watching now" })).toBeInTheDocument();
    const glance = container.querySelector<HTMLElement>(".aerie-system-glance")!;
    expect(glance.textContent).toBe("Processor34%Memory50%/data91%");
    expect(screen.getByText("All server figures")).toBeInTheDocument();
    expect(screen.getByText(/1 of 2 services running/)).toBeInTheDocument();
  });

  it("opens a service's details as a sheet", () => {
    render(<SystemView />);
    fireEvent.click(screen.getByRole("button", { name: /^Radarr\s*Not responding$/ }));
    const sheet = screen.getByRole("dialog", { name: "Radarr" });
    expect(sheet).toHaveClass("aerie-status-sheet");
    expect(within(sheet).getByRole("link", { name: "radarr.test" })).toBeInTheDocument();
    expect(within(sheet).getByRole("link", { name: "Open here" })).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("confirms a restart in a bottom sheet", () => {
    render(<SystemView />);
    fireEvent.click(screen.getByRole("button", { name: "Restart" }));
    expect(screen.getByRole("dialog", { name: "Restart Radarr?" })).not.toHaveClass("aerie-system-dialog");
  });

  it("leaves the figures out when there are none", () => {
    data.value = { ...world(), metrics: null };
    const { container } = render(<SystemView />);
    expect(container.querySelector(".aerie-system-glance")).toBeNull();
  });
});

describe("the disk forecast on a phone", () => {
  it("uses the same words, under the fullest disk too", () => {
    phone.value = true;
    data.value = { ...world(), diskForecasts: [{ name: "/data", text: "Full in about 3 months at the current pace" }] };
    render(<SystemView />);
    // Once in the glance, once among all the figures.
    expect(screen.getAllByText("Full in about 3 months at the current pace")).toHaveLength(2);
  });
});

describe("the disk warning", () => {
  it("links to Free up space with library write", () => {
    render(<SystemView />);
    expect(screen.getByRole("link", { name: "Free up space" })).toHaveAttribute("href", "/library/space");
  });

  it("has no such link without it", () => {
    portal.value = admin({ role: "user", levels: { ...NO_LEVELS, system: "write", library: "read" } });
    render(<SystemView />);
    expect(screen.queryByRole("link", { name: "Free up space" })).not.toBeInTheDocument();
  });
});

describe("a refused key on the System page", () => {
  it("counts as a problem with a button to the service's page", () => {
    data.value = { ...data.value, services: [svc("sonarr", { name: "Sonarr", keyRefused: true })] };
    portal.value = admin();
    render(<SystemView />);
    expect(screen.getByRole("heading", { name: "Sonarr refuses its key" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Enter a new key" }).getAttribute("href")).toBe("/admin/services/sonarr");
  });

  it("stays away while an admin previews as member", () => {
    data.value = { ...data.value, services: [svc("sonarr", { name: "Sonarr", cat: "stream", keyRefused: true })] };
    portal.value = admin({ role: "user", user: { id: "u1", name: "Ada", role: "admin" } });
    render(<SystemView />);
    expect(screen.queryByText("Sonarr refuses its key")).toBeNull();
  });
});
