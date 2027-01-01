import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, waitFor, within, act } from "@testing-library/react";
import { okRegion, render } from "../messages";
import React from "react";

// A service's page and the page for adding one, against mocked server actions: what is sent on
// Save and Test, that nothing typed is lost without asking, and what the page shows.
const actions = vi.hoisted(() => ({
  setVisibility: vi.fn(),
  upsertService: vi.fn(),
  setServiceSecret: vi.fn(),
  mergeServiceForwardAuth: vi.fn(),
  clearServiceForwardAuth: vi.fn(),
  deleteService: vi.fn(),
  serviceExists: vi.fn(),
  detectServiceVersion: vi.fn(),
  probeServiceVersion: vi.fn(),
  testStoredConnection: vi.fn(),
  restartServiceContainer: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn() }));
const refresh = vi.hoisted(() => vi.fn());
const patchData = vi.hoisted(() => vi.fn());
const toggleFavorite = vi.hoisted(() => vi.fn());

vi.mock("@/app/(portal)/admin/actions", () => actions);
vi.mock("@/app/(portal)/admin/plex-actions", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/portal/DataProvider", () => ({
  useData: vi.fn(),
  useRefresh: () => refresh,
  usePatchData: () => patchData,
}));
vi.mock("@/components/portal/PortalProvider", () => ({
  usePortal: () => ({ favorites: [], toggleFavorite, setModalOpen: vi.fn() }),
}));
vi.mock("@/components/modals/LogsModal", () => ({ LogsModal: ({ serviceName }: { serviceName: string }) => <div>logs of {serviceName}</div> }));

import { useData } from "@/components/portal/DataProvider";
import { ServiceView } from "@/components/views/admin/service/ServiceView";
import { navigate } from "@/lib/navGuard";

const sonarr = {
  id: "sonarr", name: "Sonarr", cat: "automation", icon: "live_tv", host: "sonarr.test", scheme: "https",
  internalUrl: "http://sonarr:8989", embeddable: true, keepAlive: false, active: true, hasSecret: true,
  version: "4.0", status: "up", uptime: 99.9, ms: 5, beats: [1, 1], note: "TV",
};

const data = (services: object[] = [sonarr], extra: object = {}) => ({
  allServices: services,
  groups: [{ name: "admins", label: "Admins" }, { name: "friends", label: "Friends" }, { name: "guests", label: "Guests" }],
  visibility: [{ serviceId: "sonarr", groupName: "friends", visible: true }],
  adminGroup: "admins",
  ...extra,
});
const seed = (services?: object[], extra?: object) => vi.mocked(useData).mockReturnValue(data(services, extra) as never);

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const newService = (name = "Grafana", host = "grafana.lan") => {
  render(<ServiceView />);
  type("Name", name);
  type("Address", host);
};
const sent = () => actions.upsertService.mock.calls.at(-1)![0];

beforeEach(() => {
  vi.clearAllMocks();
  for (const action of Object.values(actions)) action.mockReset();
  actions.serviceExists.mockResolvedValue(false);
  actions.detectServiceVersion.mockResolvedValue(null);
  seed();
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => [] })));
});
afterEach(() => vi.unstubAllGlobals());

describe("a service's page — saving", () => {
  it("sends the whole service to the same actions, and keeps the stored key when the field is empty", async () => {
    render(<ServiceView id="sonarr" />);
    expect(field("Key").value).toBe("");
    type("Note", "Series");
    press("Save");

    await waitFor(() => expect(actions.setVisibility).toHaveBeenCalledTimes(3));
    expect(sent()).toEqual({
      id: "sonarr", name: "Sonarr", cat: "automation", icon: "live_tv", logoSlug: null, host: "sonarr.test",
      baseUrl: "https://sonarr.test", internalUrl: "http://sonarr:8989", embeddable: true, keepAlive: false,
      active: true, central: false, centralLabel: null, version: "4.0", note: "Series", monitoringKey: null,
      lokiQuery: null, containerName: null, portainerEndpointId: null, insecureTls: false,
    });
    expect(actions.setServiceSecret).not.toHaveBeenCalled();
    expect(actions.mergeServiceForwardAuth).not.toHaveBeenCalled();
    expect(actions.serviceExists).not.toHaveBeenCalled();
    expect(actions.setVisibility.mock.calls).toEqual([["sonarr", "admins", true], ["sonarr", "friends", true], ["sonarr", "guests", false]]);
    await waitFor(() => expect(okRegion()).toHaveTextContent("Saved changes to Sonarr"));
    expect(router.push).not.toHaveBeenCalled();
  });

  it("keeps a group that sees the service only through its category", async () => {
    // No rule for either group: streaming services are visible until someone says otherwise.
    seed([{ ...sonarr, cat: "stream" }], { visibility: [] });
    render(<ServiceView id="sonarr" />);
    expect(screen.getByRole("button", { name: "Friends" })).toHaveAttribute("aria-pressed", "true");
    type("Note", "Series");
    press("Save");
    await waitFor(() => expect(actions.setVisibility).toHaveBeenCalledWith("sonarr", "friends", true));
    expect(actions.setVisibility).toHaveBeenCalledWith("sonarr", "guests", true);
  });

  it("writes a typed key and the switches that were changed", async () => {
    render(<ServiceView id="sonarr" />);
    type("Key", " new-key ");
    press("Friends");
    press("Turned on");
    press("Accept a self-signed certificate");
    press("Save");

    await waitFor(() => expect(actions.setServiceSecret).toHaveBeenCalledWith("sonarr", "new-key"));
    await waitFor(() => expect(actions.setVisibility).toHaveBeenCalledWith("sonarr", "friends", false));
    expect(sent()).toMatchObject({ active: false, insecureTls: true });
    // Nothing is left to discard, and the key field is empty again.
    await waitFor(() => expect(screen.getByRole("button", { name: "Discard" })).toBeDisabled());
    expect(field("Key").value).toBe("");
  });

  it("asks for a version when none is entered", async () => {
    seed([{ ...sonarr, version: "" }]);
    actions.detectServiceVersion.mockResolvedValue("5.1");
    render(<ServiceView id="sonarr" />);
    press("Save");
    await waitFor(() => expect(okRegion()).toHaveTextContent("Saved — v5.1 detected"));
  });

  it("shows the change at once, visibility included", async () => {
    render(<ServiceView id="sonarr" />);
    type("Note", "Series");
    press("Friends");
    press("Save");
    await waitFor(() => expect(patchData).toHaveBeenCalled());
    const next = patchData.mock.calls[0][0]({ services: [sonarr], visibility: [{ serviceId: "plex", groupName: "friends", visible: true }] });
    expect(next.services[0]).toMatchObject({ id: "sonarr", note: "Series" });
    expect(next.visibility).toContainEqual({ serviceId: "sonarr", groupName: "friends", visible: false });
    expect(next.visibility).toContainEqual({ serviceId: "plex", groupName: "friends", visible: true });
  });

  it("says so when saving fails, and keeps what was typed", async () => {
    actions.upsertService.mockRejectedValue(new Error("db"));
    render(<ServiceView id="sonarr" />);
    type("Note", "Series");
    press("Save");
    expect(await screen.findByText("That couldn't be saved. Try again.")).toBeInTheDocument();
    expect(field("Note").value).toBe("Series");
  });

  it("sends the forward-auth sign-in, and removes it when asked", async () => {
    seed([{ ...sonarr, forwardAuthConfig: { method: "basic", username: "svc" } }]);
    render(<ServiceView id="sonarr" />);
    expect(field("Service account").value).toBe("svc");
    fireEvent.change(field("Forward-auth"), { target: { value: "bearer" } });
    type("Token URL", "https://a.test/token");
    type("Client ID", "cid");
    press("Save");
    await waitFor(() =>
      expect(actions.mergeServiceForwardAuth).toHaveBeenCalledWith("sonarr", {
        method: "bearer", tokenUrl: "https://a.test/token", clientId: "cid", username: "svc", password: "", scope: undefined,
      }),
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled());
    fireEvent.change(field("Forward-auth"), { target: { value: "remove" } });
    press("Save");
    await waitFor(() => expect(actions.clearServiceForwardAuth).toHaveBeenCalledWith("sonarr"));
  });
});

describe("a service's page — every setting reaches the server", () => {
  it("sends each field of More and the addresses", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => [{ key: "a_sonarr", name: "sonarr" }] })));
    seed(undefined, { lokiConfigured: true, portainerConfigured: true });
    render(<ServiceView id="sonarr" />);
    fireEvent.change(await screen.findByLabelText("Gatus endpoint"), { target: { value: "a_sonarr" } });
    type("Address", "http://tv.test");
    type("Address inside your network", "https://10.0.0.2:8989");
    type("Name", "Series");
    press("Streaming");
    press("Show in the spotlight");
    type("Spotlight label", "Watch");
    type("Version", "4.4");
    type("Loki query", '{app="tv"}');
    type("Container name", "tv");
    type("Endpoint id", "2");
    fireEvent.change(field("Forward-auth"), { target: { value: "bearer" } });
    type("Token URL", " https://a.test/token ");
    type("Client ID", "cid");
    type("Service account", "svc");
    type("App password", "pw");
    type("Scope", "email");
    press("Save");

    await waitFor(() => expect(actions.mergeServiceForwardAuth).toHaveBeenCalled());
    expect(sent()).toMatchObject({
      name: "Series", cat: "stream", host: "tv.test", baseUrl: "http://tv.test", internalUrl: "https://10.0.0.2:8989",
      central: true, centralLabel: "Watch", version: "4.4", monitoringKey: "a_sonarr", lokiQuery: '{app="tv"}',
      containerName: "tv", portainerEndpointId: "2",
    });
    expect(actions.mergeServiceForwardAuth).toHaveBeenCalledWith("sonarr", {
      method: "bearer", tokenUrl: "https://a.test/token", clientId: "cid", username: "svc", password: "pw", scope: "email",
    });
  });

  it("keeps an address as typed until the field is left", () => {
    render(<ServiceView id="sonarr" />);
    type("Address", "moved.test");
    expect(field("Address").value).toBe("moved.test");
    fireEvent.blur(field("Address"));
    expect(field("Address").value).toBe("https://moved.test");
  });
});

describe("a save that only partly worked", () => {
  it("doesn't show as saved what may not be", async () => {
    actions.mergeServiceForwardAuth.mockRejectedValue(new Error("bad"));
    render(<ServiceView id="sonarr" />);
    fireEvent.change(field("Forward-auth"), { target: { value: "basic" } });
    press("Save");
    expect(await screen.findByText(/Invalid forward-auth config/)).toBeInTheDocument();
    expect(patchData).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
    expect(field("Forward-auth").value).toBe("basic");
  });

  it("keeps who was chosen to see a new service, and saves it under the same id", async () => {
    actions.mergeServiceForwardAuth.mockRejectedValueOnce(new Error("bad"));
    newService("Jellyfin");
    fireEvent.change(field("Forward-auth"), { target: { value: "basic" } });
    press("Save");
    expect(await screen.findByText(/Invalid forward-auth config/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Friends" })).toHaveAttribute("aria-pressed", "true");

    actions.serviceExists.mockResolvedValue(true);
    press("Save");
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/admin"));
    expect(actions.setVisibility).toHaveBeenCalledWith("jellyfin", "friends", true);
  });
});

describe("messages", () => {
  /** The page is left for another; the portal around it stays. */
  const leave = (view: ReturnType<typeof render>) => view.rerender(<p>Another page</p>);

  it("are still there on the next page", async () => {
    const view = render(<ServiceView id="sonarr" />);
    press("Save");
    await waitFor(() => expect(okRegion()).toHaveTextContent("Saved changes to Sonarr"));
    leave(view);
    expect(okRegion()).toHaveTextContent("Saved changes to Sonarr");
  });

  it("arrive when the save ends after the page was left", async () => {
    let answer!: (version: string) => void;
    actions.detectServiceVersion.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    seed([]);
    const view = render(<ServiceView />);
    type("Name", "Grafana");
    type("Address", "grafana.lan");
    type("Key", "k");
    press("Save");
    await waitFor(() => expect(actions.detectServiceVersion).toHaveBeenCalled());
    leave(view);
    await act(async () => answer("11.0"));
    expect(okRegion()).toHaveTextContent("Grafana added — v11.0 detected");
  });

  it("follow a removal", async () => {
    const view = render(<ServiceView id="sonarr" />);
    press("Remove Sonarr from Aerie");
    press("Remove");
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    leave(view);
    expect(okRegion()).toHaveTextContent("Sonarr removed");
  });
});

describe("adding a service", () => {
  it("saves under the name's id and goes to the list", async () => {
    newService();
    press("Save");
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/admin"));
    expect(sent()).toMatchObject({ id: "grafana", name: "Grafana", host: "grafana.lan", baseUrl: "https://grafana.lan", internalUrl: null });
    // A known name brings its category; friends don't see infrastructure by default.
    expect(sent().cat).toBe("infra");
    expect(actions.setVisibility).toHaveBeenCalledWith("grafana", "friends", false);
    expect(actions.setVisibility).toHaveBeenCalledWith("grafana", "guests", false);
  });

  it("can't be saved without a name and an address", () => {
    render(<ServiceView />);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    type("Name", "Grafana");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("refuses an id that exists", async () => {
    actions.serviceExists.mockResolvedValue(true);
    newService();
    press("Save");
    expect(await screen.findByText(/already exists/)).toBeInTheDocument();
    expect(actions.upsertService).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("refuses the id “new”, which is this page's address", async () => {
    newService("New");
    press("Save");
    expect(await screen.findByText(/can't be a service's name/)).toBeInTheDocument();
    expect(actions.upsertService).not.toHaveBeenCalled();
  });

  it("starts from a found address without saving anything", () => {
    render(<ServiceView prefill={{ name: "grafana", host: "grafana.lan", scheme: "http" }} />);
    expect(field("Name").value).toBe("grafana");
    expect(field("Address").value).toBe("http://grafana.lan");
    expect(screen.getByRole("button", { name: "Discard" })).toBeDisabled();
    expect(actions.upsertService).not.toHaveBeenCalled();
  });

  it("saves before testing, then stays with that service whatever it is renamed to", async () => {
    actions.testStoredConnection.mockResolvedValue("9.9.9");
    newService();
    expect(screen.getByTitle("Save and test connection")).toBeDisabled();
    type("Key", "k");
    press("Test");

    expect(await screen.findByText("Connected · v9.9.9")).toBeInTheDocument();
    expect(actions.upsertService.mock.invocationCallOrder[0]).toBeLessThan(actions.testStoredConnection.mock.invocationCallOrder[0]);
    expect(actions.setServiceSecret).toHaveBeenCalledWith("grafana", "k");
    expect(screen.getByRole("heading", { level: 1, name: "Grafana" })).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();

    actions.serviceExists.mockResolvedValue(true);
    type("Name", "Graphs");
    press("Save");
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/admin"));
    expect(sent()).toMatchObject({ id: "grafana", name: "Graphs" });
  });

  it("shows a failed test", async () => {
    actions.testStoredConnection.mockResolvedValue(null);
    render(<ServiceView id="sonarr" />);
    press("Test");
    expect(await screen.findByText("Could not connect — check the address and the key")).toBeInTheDocument();
  });

  it("asks for both halves of a user and password", () => {
    newService("qBittorrent");
    fireEvent.change(field("Credentials"), { target: { value: "admin" } });
    expect(screen.getByText(/include the “:” separator/)).toBeInTheDocument();
    expect(screen.getByTitle("Save and test connection")).toBeDisabled();
  });
});

describe("unsaved changes", () => {
  const elsewhere = vi.fn();
  const shell = () => {
    render(
      <>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- stands for any link in the shell */}
        <a href={"/system"} onClick={(e) => { e.preventDefault(); elsewhere(); }}>System</a>
        <ServiceView id="sonarr" />
      </>,
    );
  };
  const link = () => fireEvent.click(screen.getByRole("link", { name: "System" }));
  const unload = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

  it("survive a poll, while untouched fields follow it", () => {
    const view = render(<ServiceView id="sonarr" />);
    type("Note", "Mine");
    seed([{ ...sonarr, note: "Theirs", host: "moved.test" }]);
    view.rerender(<ServiceView id="sonarr" />);
    expect(field("Note").value).toBe("Mine");
    expect(field("Address").value).toBe("https://moved.test");
  });

  it("stop a link until the person says to leave", async () => {
    shell();
    type("Note", "Mine");
    link();
    expect(elsewhere).not.toHaveBeenCalled();
    press("Stay here");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    link();
    press("Leave");
    await waitFor(() => expect(elsewhere).toHaveBeenCalledTimes(1));
  });

  it("guard the back link and go there when its link is gone", () => {
    render(<ServiceView id="sonarr" />);
    type("Note", "Mine");
    fireEvent.click(screen.getByRole("link", { name: "Services" }));
    expect(screen.getByRole("dialog", { name: "Leave without saving?" })).toBeInTheDocument();
  });

  it("go to the link's address when the link has closed meanwhile", async () => {
    render(<ServiceView id="sonarr" />);
    type("Note", "Mine");
    const menuLink = document.body.appendChild(Object.assign(document.createElement("a"), { href: "/following", textContent: "Following" }));
    act(() => { menuLink.click(); });
    menuLink.remove();
    press("Leave");
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/following"));
  });

  it("hold back closing the tab, until they are discarded", () => {
    shell();
    expect(unload()).toBe(false);
    type("Note", "Mine");
    expect(unload()).toBe(true);
    press("Discard");
    expect(field("Note").value).toBe("TV");
    expect(unload()).toBe(false);
    link();
    expect(elsewhere).toHaveBeenCalled();
  });

  it("are not claimed after a value is put back", () => {
    render(<ServiceView id="sonarr" />);
    type("Note", "Mine");
    type("Note", "TV");
    press("Friends");
    press("Friends");
    expect(unload()).toBe(false);
  });
});

describe("unsaved changes and moves that aren't links", () => {
  const dialog = () => screen.queryByRole("dialog", { name: "Leave without saving?" });
  const dirty = () => {
    render(<ServiceView id="sonarr" />);
    fireEvent.change(field("Address"), { target: { value: "other.lan" } });
  };

  it("are asked about before a shortcut or the palette goes anywhere", async () => {
    const go = vi.fn();
    dirty();
    act(() => navigate(go));
    expect(go).not.toHaveBeenCalled();
    press("Stay here");
    expect(dialog()).not.toBeInTheDocument();
    act(() => navigate(go));
    press("Leave");
    await waitFor(() => expect(go).toHaveBeenCalledTimes(1));
  });

  it("let a move through when nothing was changed", () => {
    const go = vi.fn();
    render(<ServiceView id="sonarr" />);
    navigate(go);
    expect(go).toHaveBeenCalledTimes(1);
  });

  it("are asked about on Back, which stays on the page until the person leaves", async () => {
    window.history.pushState({}, "", "/admin");
    window.history.pushState({}, "", "/admin/services/sonarr");
    dirty();
    act(() => window.history.back());
    expect(await screen.findByRole("dialog", { name: "Leave without saving?" })).toBeInTheDocument();
    press("Stay here");
    expect(window.history.state?.aerieUnsaved).toBe(true);
    expect(field("Address").value).toBe("other.lan");

    act(() => window.history.back());
    await screen.findByRole("dialog", { name: "Leave without saving?" });
    press("Leave");
    await waitFor(() => expect(window.location.pathname).toBe("/admin"));
  });

  it("go to the list when Back has nowhere to go", async () => {
    const back = vi.spyOn(window.history, "back");
    window.history.pushState({}, "", "/admin/services/sonarr");
    dirty();
    act(() => window.dispatchEvent(new PopStateEvent("popstate")));
    // A pop that leaves our entry in place (the phone's apps panel closing) is not Back.
    expect(dialog()).not.toBeInTheDocument();
    window.history.replaceState({}, "");
    act(() => window.dispatchEvent(new PopStateEvent("popstate")));
    back.mockImplementation(() => window.dispatchEvent(new PopStateEvent("popstate")));
    press("Leave");
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/admin"), { timeout: 2000 });
    back.mockRestore();
  });

  it("reuse the entry a reload left behind, so Back asks the first time", () => {
    window.history.pushState({ aerieUnsaved: true }, "", "/admin/services/sonarr");
    const push = vi.spyOn(window.history, "pushState");
    dirty();
    expect(push).not.toHaveBeenCalled();
    push.mockRestore();
  });

  it("leave no extra history entry behind once saved", async () => {
    window.history.pushState({}, "", "/admin/services/sonarr");
    dirty();
    expect(window.history.state?.aerieUnsaved).toBe(true);
    press("Save");
    await waitFor(() => expect(window.history.state?.aerieUnsaved).toBeFalsy());
    expect(dialog()).not.toBeInTheDocument();
  });
});

describe("a service's page — header, sections and removal", () => {
  it("shows how the connection is and what can be done with it", () => {
    seed([{ ...sonarr, canRestart: true }], { lokiConfigured: true, portainerConfigured: true });
    render(<ServiceView id="sonarr" />);
    expect(screen.getByText("Connected")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open" })).toHaveAttribute("href", "/s/sonarr");
    press("View logs");
    expect(screen.getByText("logs of Sonarr")).toBeInTheDocument();
    press("Restart");
    expect(screen.getByRole("dialog", { name: "Restart Sonarr?" })).toBeInTheDocument();
    expect(screen.getByLabelText("Loki query")).toHaveAttribute("placeholder", '{container="sonarr"}');
    type("Container name", "sonarr-tv");
    expect(screen.getByText(/logs on, container “sonarr-tv”/)).toBeInTheDocument();
    expect(screen.getAllByRole("region", { hidden: true }).map((r) => r.getAttribute("aria-label"))).toEqual(["Connection", "Who sees it", "How it opens", "More"]);
  });

  it("offers no logs or restart without their sources", () => {
    render(<ServiceView id="sonarr" />);
    expect(screen.queryByRole("button", { name: "View logs" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Restart" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Container name")).not.toBeInTheDocument();
  });

  it("lists the groups as Permissions does, the admins last", () => {
    seed(undefined, { groups: [{ name: "guests", label: "Guests" }, { name: "admins", label: "Admins" }, { name: "media-helpers", label: "Helpers" }, { name: "friends", label: "Friends" }] });
    render(<ServiceView id="sonarr" />);
    const who = screen.getByRole("region", { name: "Who sees it" });
    expect([...who.querySelectorAll("strong")].map((e) => e.textContent)).toEqual(["Friends", "Helpers", "Guests", "Admins"]);
  });

  it("locks the admin group on", () => {
    render(<ServiceView id="sonarr" />);
    const who = within(screen.getByRole("region", { name: "Who sees it" }));
    expect(who.getByRole("img", { name: "Admins: always on" })).toBeInTheDocument();
    expect(who.queryByRole("button", { name: "Admins" })).not.toBeInTheDocument();
  });

  it("hides the background switch for a service that opens in a new tab", () => {
    render(<ServiceView id="sonarr" />);
    press("Open inside Aerie");
    expect(screen.queryByRole("button", { name: "Stay open in the background" })).not.toBeInTheDocument();
  });

  it("offers a spotlight label once the service is in the spotlight, and pins at once", () => {
    render(<ServiceView id="sonarr" />);
    press("Show in the spotlight");
    type("Spotlight label", "Series");
    press("Pin to rail");
    expect(toggleFavorite).toHaveBeenCalledWith("sonarr");
  });

  it("detects a version, asking the typed address when a key is typed", async () => {
    actions.detectServiceVersion.mockResolvedValue("4.1");
    render(<ServiceView id="sonarr" />);
    press("Detect");
    await waitFor(() => expect(field("Version").value).toBe("4.1"));

    actions.probeServiceVersion.mockResolvedValue("4.2");
    type("Key", "k");
    press("Detect");
    await waitFor(() => expect(field("Version").value).toBe("4.2"));
    expect(actions.probeServiceVersion).toHaveBeenCalledWith("http://sonarr:8989", "k", "sonarr", false);
  });

  it("lists the Gatus endpoints, keeping a stored one that is gone", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => [{ key: "a_sonarr", name: "sonarr", group: "apps" }] })));
    seed([{ ...sonarr, monitoringKey: "old" }]);
    render(<ServiceView id="sonarr" />);
    expect(await screen.findByRole("option", { name: "apps / sonarr" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /old \(stored/ })).toBeInTheDocument();
  });

  it("asks before removing", async () => {
    render(<ServiceView id="sonarr" />);
    press("Remove Sonarr from Aerie");
    expect(actions.deleteService).not.toHaveBeenCalled();
    press("Remove");
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/admin"));
    expect(actions.deleteService).toHaveBeenCalledWith("sonarr");
    expect(patchData.mock.calls[0][0]({ services: [sonarr] }).services).toEqual([]);
  });

  it("stays when removing fails", async () => {
    actions.deleteService.mockRejectedValue(new Error("db"));
    render(<ServiceView id="sonarr" />);
    press("Remove Sonarr from Aerie");
    press("Remove");
    expect(await screen.findByText("Sonarr couldn't be removed. Try again.")).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("says when the service is gone", () => {
    seed([]);
    render(<ServiceView id="sonarr" />);
    expect(screen.getByText("This service is no longer here.")).toBeInTheDocument();
  });
});

describe("a service that refuses its key", () => {
  it("says so at the top and at the key field, with where to find a new one", () => {
    seed([{ ...sonarr, keyRefused: true }]);
    render(<ServiceView id="sonarr" />);
    expect(screen.getByText("Refuses its key")).toBeTruthy();
    expect(screen.getByText("Sonarr answered “401 Unauthorized”. Copy the key from Sonarr under Settings, General.")).toBeTruthy();
    expect(field("Key").getAttribute("aria-invalid")).toBe("true");
    expect(field("Key").placeholder).toBe("Paste the new key");
  });

  it("knows a renamed qBittorrent by its logo", () => {
    seed([{ ...sonarr, id: "qbit", name: "Qbit", logoSlug: "qbittorrent", keyRefused: true }]);
    render(<ServiceView id="qbit" />);
    expect(screen.getByText("Qbit refused the sign-in.")).toBeTruthy();
    type("Credentials", "admin");
    expect(screen.getByText(/include the “:” separator/)).toBeInTheDocument();
  });

  it.each([
    ["qbittorrent", "qBittorrent", "qBittorrent refused the sign-in."],
    ["grafana", "Grafana", "Grafana answered “401 Unauthorized”."],
  ])("leaves out where to find it for %s", (id, name, text) => {
    seed([{ ...sonarr, id, name, keyRefused: true }]);
    render(<ServiceView id={id} />);
    expect(screen.getByText(text)).toBeTruthy();
  });
});

describe("a service's page — the tab's title", () => {
  it("names the service, and keeps the server's word for one that is gone", () => {
    document.head.innerHTML = "<title>Settings: Services · AERIE</title>";
    const gone = render(<ServiceView id="nope" />);
    expect(document.title).toBe("Settings: Services · AERIE");
    gone.unmount();
    render(<ServiceView id="sonarr" />);
    expect(document.title).toBe("Sonarr · AERIE");
  });
});
