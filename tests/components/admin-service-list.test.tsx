import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import React from "react";

const mobile = vi.hoisted(() => ({ value: false }));
const data = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const actions = vi.hoisted(() => ({ dismissTraefikHost: vi.fn(async () => {}), restoreTraefikHost: vi.fn(async () => {}) }));
const patch = vi.hoisted(() => vi.fn());

vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => mobile.value }));
vi.mock("@/app/(portal)/admin/actions", () => actions);
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data.value, useSnapshot: (pick: (s: unknown) => unknown) => pick(data.value), useRefresh: () => vi.fn(), usePatchData: () => patch }));

import { ServicesView } from "@/components/views/admin/ServicesView";

const mkSvc = (name: string, over: Record<string, unknown> = {}) => ({
  id: name.toLowerCase(), name, cat: "automation", icon: "dns", host: `${name.toLowerCase()}.test`, scheme: "https",
  embeddable: false, active: true, keepAlive: false, hasSecret: true, status: "up", uptime: 99, ms: 5, beats: [1, 1], note: "", ...over,
});
const route = (host: string, over: Record<string, unknown> = {}) => ({ router: `${host}@docker`, hosts: [host], tls: true, ...over });

const seed = (services: unknown[], over: Record<string, unknown> = {}) => {
  data.value = {
    services, allServices: services, visibility: [], adminGroup: "admins",
    groups: [{ name: "admins", label: "Admins" }, { name: "friends", label: "Friends" }],
    traefikDiscovered: [], traefikDismissed: [], metrics: null, metricsSource: "prometheus",
    prometheusConfigured: false, beszelConfigured: false, beszelSystemId: null, ...over,
  };
};

const rows = () => within(screen.getByRole("table", { name: "Services" })).getAllByRole("row").slice(1);
const cells = (name: string) => {
  const row = rows().find((r) => within(r).queryByText(name))!;
  // Without the icons, whose names are text to jsdom.
  return within(row).getAllByRole("cell").map((c) => {
    const copy = c.cloneNode(true) as HTMLElement;
    copy.querySelectorAll(".material-symbols-outlined").forEach((i) => i.remove());
    return copy.textContent;
  });
};

beforeEach(() => {
  mobile.value = false;
  vi.clearAllMocks();
});

describe("Admin — the list of services on desktop", () => {
  const all = [
    mkSvc("Sonarr", { embeddable: true, keepAlive: true }),
    mkSvc("Radarr", { embeddable: true }),
    mkSvc("Bazarr", { beats: [0, 0], status: "down" }),
    mkSvc("Plex", { cat: "stream" }),
    mkSvc("Prowlarr", { hasSecret: false }),
    mkSvc("Nzbget", { active: false }),
    mkSvc("Overseerr", { cat: "request", beats: [], status: "unknown" }),
    mkSvc("Gatus", { hasSecret: false, beats: [], status: "unknown" }),
  ];

  it("says for each service how it is connected, who sees it and how it opens", () => {
    seed(all);
    render(<ServicesView />);
    expect(cells("Sonarr").slice(1, 4)).toEqual(["Connected", "Only admins", "In Aerie, stays open"]);
    expect(cells("Radarr")[3]).toBe("In Aerie");
    expect(cells("Plex").slice(1, 4)).toEqual(["Connected", "Friends", "In a new tab"]);
    expect(cells("Bazarr")[1]).toBe("Not responding");
    expect(cells("Prowlarr")[1]).toBe("No key, opens only");
    expect(cells("Nzbget")[1]).toBe("Turned off");
    expect(cells("Overseerr")[1]).toBe("Key saved, not checked");
    // Needs no key and nothing checks it: a dash, with words for screen readers.
    expect(cells("Gatus")[1]).toBe("–Nothing to check");
  });

  it("orders problems first, then by name, and links each to its page", () => {
    seed(all);
    render(<ServicesView />);
    expect(rows().map((r) => within(r).getByRole("link").getAttribute("aria-label"))).toEqual(
      ["Bazarr", "Gatus", "Nzbget", "Overseerr", "Plex", "Prowlarr", "Radarr", "Sonarr"].map((n) => `Settings for ${n}`),
    );
    expect(screen.getByRole("link", { name: "Settings for Plex" })).toHaveAttribute("href", "/admin/services/plex");
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pin|Restart|logs/i })).not.toBeInTheDocument();
  });

  it("says what needs you and links to System", () => {
    seed(all);
    render(<ServicesView />);
    expect(screen.getByRole("heading", { level: 1, name: "One service isn’t responding." })).toBeInTheDocument();
    expect(screen.getByText(/Bazarr isn’t responding/)).toHaveTextContent("4 of 5 services answer.");
    expect(screen.getByRole("link", { name: "System" })).toHaveAttribute("href", "/system");
    expect(screen.getByRole("link", { name: "Add a service" })).toHaveAttribute("href", "/admin/services/new");
  });

  it("filters by name and address without changing the heading", () => {
    seed([mkSvc("Sonarr", { host: "tv.test" }), mkSvc("Radarr")]);
    render(<ServicesView />);
    const search = screen.getByRole("searchbox", { name: "Find a service" });
    fireEvent.change(search, { target: { value: "tv.te" } });
    expect(rows()).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Every service is connected." })).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.getByText("No services match.")).toBeInTheDocument();
  });

  it("shows no table and no claim before there is a service", () => {
    seed([]);
    render(<ServicesView />);
    expect(screen.getByRole("heading", { level: 1, name: "No services yet." })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});

describe("Admin — the list of services on a phone", () => {
  it("makes each row the link, with name and connection, and has no search", () => {
    mobile.value = true;
    seed([mkSvc("Sonarr"), mkSvc("Bazarr", { beats: [0, 0], status: "down" })]);
    render(<ServicesView />);
    const links = within(screen.getByRole("list")).getAllByRole("link");
    expect(links.map((l) => [l.getAttribute("href"), l.textContent])).toEqual([
      ["/admin/services/bazarr", expect.stringContaining("Not responding")],
      ["/admin/services/sonarr", expect.stringContaining("Connected")],
    ]);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add" })).toHaveAttribute("href", "/admin/services/new");
    expect(screen.getByRole("link", { name: "System" })).toBeInTheDocument();
  });
});

describe.each([[false], [true]])("Admin — addresses that aren't in Aerie (phone=%s)", (isPhone) => {
  beforeEach(() => {
    mobile.value = isPhone;
  });
  const found = { traefikDiscovered: [route("wiki.test")], traefikDismissed: ["grafana.test", "vault.test"] };

  it("opens the new service's page filled in", () => {
    seed([], found);
    render(<ServicesView />);
    expect(screen.getByRole("link", { name: "Add wiki.test" })).toHaveAttribute("href", "/admin/services/new?host=wiki.test&tls=1");
  });

  it("ignores an address, and drops it from the list at once", () => {
    seed([], found);
    render(<ServicesView />);
    fireEvent.click(screen.getByRole("button", { name: "Ignore wiki.test" }));
    expect(actions.dismissTraefikHost).toHaveBeenCalledWith("wiki.test");
    const next = patch.mock.calls[0][0]({ ...data.value });
    expect(next.traefikDiscovered).toEqual([]);
    expect(next.traefikDismissed).toContain("wiki.test");
  });

  it("brings an ignored address back", () => {
    seed([], found);
    render(<ServicesView />);
    expect(screen.queryByText("grafana.test")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "2 ignored addresses" }));
    fireEvent.click(screen.getByRole("button", { name: "Bring back grafana.test" }));
    expect(actions.restoreTraefikHost).toHaveBeenCalledWith("grafana.test");
    expect(patch.mock.calls[0][0]({ ...data.value }).traefikDismissed).toEqual(["vault.test"]);
  });
});

describe("Admin — nothing found", () => {
  it("leaves the part out without addresses, and says so when all are ignored", () => {
    seed([]);
    const { unmount } = render(<ServicesView />);
    expect(screen.queryByText("Not in Aerie yet")).not.toBeInTheDocument();
    unmount();
    seed([], { traefikDismissed: ["a.test"] });
    render(<ServicesView />);
    expect(screen.getByText("Traefik serves no other addresses.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1 ignored address" })).toBeInTheDocument();
  });
});

describe("Admin — a service that refuses its key", () => {
  const sonarr = mkSvc("Sonarr", { keyRefused: true });

  it("puts a card on top, says so in the row and counts it as not answering", () => {
    seed([mkSvc("Bazarr", { beats: [0, 0], status: "down" }), mkSvc("Radarr"), sonarr]);
    render(<ServicesView />);
    expect(screen.getByRole("heading", { level: 1, name: "One service needs a new key." })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Sonarr refuses its key" })).toBeTruthy();
    expect(screen.getByText("Series and their downloads are missing until it has a new one.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Enter a new key" }).getAttribute("href")).toBe("/admin/services/sonarr");
    expect(screen.getByRole("link", { name: "Open Sonarr" }).getAttribute("href")).toBe("/s/sonarr");
    expect(cells("Sonarr")[1]).toBe("Refuses its key");
    expect(within(rows()[0]).getByText("Sonarr")).toBeTruthy();
    expect(document.body.textContent).toContain("1 of 3 services answer. Bazarr isn’t responding");
  });

  it("keeps the card and heading for one that doesn't respond either, and counts it once", () => {
    seed([mkSvc("Sonarr", { keyRefused: true, beats: [0, 0], status: "down" }), mkSvc("Radarr")]);
    render(<ServicesView />);
    expect(screen.getByRole("heading", { level: 1, name: "One service needs a new key." })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Sonarr refuses its key" })).toBeTruthy();
    expect(cells("Sonarr")[1]).toBe("Not responding");
    expect(document.body.textContent).toContain("1 of 2 services answer. Sonarr isn’t responding");
  });

  it("has a heading and a card each for two, on a phone too", () => {
    mobile.value = true;
    seed([sonarr, mkSvc("Radarr", { keyRefused: true })]);
    render(<ServicesView />);
    expect(screen.getByRole("heading", { level: 1, name: "Two services need new keys." })).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Enter a new key" })).toHaveLength(2);
  });
});
