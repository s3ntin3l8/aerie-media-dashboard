import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, waitFor, within } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS } from "@/lib/auth/sections";

// The real shell, provider, EmbedHost and ServiceView. The router is jsdom's own history,
// so "back" is a real one.
const nav = vi.hoisted(() => ({ path: "/", render: () => {}, replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.path,
  useRouter: () => ({ push: vi.fn(), replace: nav.replace }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/app/(portal)/actions", () => ({ signOutAction: vi.fn(), setFavoritesAction: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/app/(portal)/admin/actions", () => ({ setQueueSource: vi.fn() }));
const snap = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => snap.value }));
vi.mock("@/components/mobile/screens/MobileDashboard", () => ({ MobileDashboard: () => <div data-testid="m-home" /> }));

import { originFor, rememberOrigin } from "@/lib/embed/origin";
import { MobileShell } from "@/components/mobile/MobileShell";
import { MobileProvider } from "@/components/mobile/MobileProvider";
import { PortalProvider } from "@/components/portal/PortalProvider";

const service = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id, name, cat: "automation", icon: "dns", host: `${id}.test`, scheme: "https", embeddable: true,
  active: true, keepAlive: false, version: "1", status: "up", uptime: 100, ms: 1, beats: [], ...over,
});
const SERVICES = [
  service("radarr", "Radarr"),
  service("sonarr", "Sonarr"),
  service("bazarr", "Bazarr", { status: "down" }),
  service("plex", "Plex", { embeddable: false, status: "unknown" }),
];

let listener: ((e: MediaQueryListEvent) => void) | null = null;
let original: typeof window.matchMedia;
const resize = (phone: boolean) => act(() => listener?.({ matches: phone } as MediaQueryListEvent));

function shell({ phone = true, favorites = ["radarr", "bazarr", "plex"] } = {}) {
  window.matchMedia = vi.fn(() => ({
    matches: phone,
    addEventListener: (_t: string, cb: (e: MediaQueryListEvent) => void) => { listener = cb; },
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  const tree = () => (
    <PortalProvider user={{ id: "u1", name: "Ada", email: "a@x", role: "admin", levels: ADMIN_LEVELS } as never} favorites={favorites}>
      <MobileProvider initialIsMobile={phone}>
        <MobileShell>
          <div data-testid="page" />
        </MobileShell>
      </MobileProvider>
    </PortalProvider>
  );
  const view = render(tree());
  nav.render = () => {
    nav.path = window.location.pathname;
    view.rerender(tree());
  };
  const go = (path: string) =>
    act(() => {
      window.history.pushState(null, "", path);
      nav.render();
    });
  return { ...view, go };
}

const onPop = () => nav.render();
const back = () =>
  act(async () => {
    const popped = new Promise((r) => window.addEventListener("popstate", r, { once: true }));
    window.history.back();
    await popped;
  });
const openSheet = () => fireEvent.click(screen.getByRole("button", { name: "Apps" }));
const sheet = () => screen.getByRole("dialog", { name: "Apps" });
const tile = (name: RegExp) => within(sheet()).getByRole("link", { name: new RegExp(`^(?!Open ).*${name.source}`, "i") });
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
const at = (path: string) => waitFor(() => expect(nav.path).toBe(path));
const frames = () => document.querySelectorAll("iframe");
const frame = (name: string) => screen.getByTitle(`${name} (embedded)`);

beforeEach(() => {
  original = window.matchMedia;
  snap.value = { services: SERVICES, visibility: [], users: [], requests: [], nowPlaying: [] };
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  nav.path = "/";
  nav.replace.mockReset().mockImplementation((href: string) => {
    window.history.replaceState(null, "", href);
    nav.render();
  });
  window.addEventListener("popstate", onPop);
});
afterEach(() => {
  window.removeEventListener("popstate", onPop);
  window.matchMedia = original;
});

describe("the app a phone holds", () => {
  it("is the same iframe after leaving and returning", async () => {
    const { go } = shell();
    go("/s/sonarr");
    const node = frame("Sonarr");
    await back();
    expect(nav.path).toBe("/");
    go("/s/sonarr");
    expect(frame("Sonarr")).toBe(node);
  });

  it("is replaced by the next one", () => {
    const { go } = shell();
    go("/s/sonarr");
    go("/s/radarr");
    expect(frames()).toHaveLength(1);
    expect(frame("Radarr")).toBeInTheDocument();
  });

  it("loads again, without an error, when it is no longer in memory", () => {
    localStorage.setItem("aerie.lastService", "sonarr");
    const { go } = shell();
    openSheet();
    expect(tile(/sonarr/i)).toHaveTextContent("Recently opened");
    fireEvent.click(within(sheet()).getByRole("button", { name: "Close" }));
    go("/s/sonarr");
    expect(frames()).toHaveLength(1);
    expect(screen.queryByText("Session may have expired")).toBeNull();
  });

  it("is the one on screen after narrowing with several kept", () => {
    snap.value = { ...snap.value, services: SERVICES.map((s) => ({ ...s, keepAlive: s.embeddable })) };
    const { go } = shell({ phone: false });
    go("/s/radarr");
    go("/s/sonarr");
    const node = frame("Sonarr");
    expect(frames()).toHaveLength(2);
    resize(true);
    expect(frames()).toHaveLength(1);
    expect(frame("Sonarr")).toBe(node);
    resize(false);
    expect(frame("Sonarr")).toBe(node);
  });

  it("isn't mounted for an app without permission", () => {
    snap.value = { ...snap.value, services: SERVICES.filter((s) => s.id !== "sonarr") };
    const { go } = shell();
    go("/s/sonarr");
    expect(frames()).toHaveLength(0);
    expect(screen.queryByRole("heading", { name: "Sonarr" })).toBeNull();
    // The route's own page answers, with the not-found the server gave it.
    expect(screen.getByTestId("page")).toBeInTheDocument();
  });
});

describe("the slim bar and the desktop dialog", () => {
  it("reloads the open app", () => {
    const { go } = shell();
    go("/s/sonarr");
    const node = frame("Sonarr");
    fireEvent.click(screen.getByRole("button", { name: "Reload Sonarr" }));
    expect(frame("Sonarr")).not.toBe(node);
  });

  it("takes no history entry on desktop", () => {
    const { go } = shell({ phone: false, favorites: [] });
    go("/s/sonarr");
    const length = window.history.length;
    openSheet();
    expect(window.history.length).toBe(length);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(nav.path).toBe("/s/sonarr");
  });
});

describe("the apps sheet", () => {
  it("shows the held app on top, the pins, and says only of a down app that it isn't responding", () => {
    const { go } = shell();
    go("/s/sonarr");
    openSheet();
    expect(tile(/sonarr/i)).toHaveTextContent("Open, as you left it");
    const pins = within(sheet()).getByRole("list", { name: "Pinned apps" });
    expect(within(pins).getAllByRole("link").map((a) => a.textContent)).toEqual(["dnsRadarr", "dnsBazarrNot responding", "dnsPlexNew tab"]);
    expect(within(sheet()).getByRole("link", { name: "Open Sonarr in a new tab" })).toHaveAttribute("href", "https://sonarr.test");
    fireEvent.click(within(sheet()).getByRole("button", { name: "Pin Sonarr" }));
    expect(within(sheet()).getByRole("button", { name: "Unpin Sonarr" })).toBeInTheDocument();
    fireEvent.click(within(sheet()).getByRole("button", { name: "All apps" }));
    expect(within(sheet()).getByRole("list", { name: "All apps" })).toBeInTheDocument();
  });

  it("lists all apps straight away with nothing pinned, and has no way back off an app", () => {
    shell({ favorites: [] });
    openSheet();
    expect(within(sheet()).getAllByRole("link")).toHaveLength(SERVICES.length);
    expect(within(sheet()).queryByRole("button", { name: "Back to Aerie" })).toBeNull();
    expect(within(sheet()).queryByRole("button", { name: "All apps" })).toBeNull();
  });

  it("says so when there are no apps", () => {
    snap.value = { ...snap.value, services: [] };
    shell();
    openSheet();
    expect(sheet()).toHaveTextContent("No apps to show yet.");
  });

  it("closes on back before the app is left", async () => {
    const { go } = shell();
    go("/s/sonarr");
    openSheet();
    await back();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(nav.path).toBe("/s/sonarr");
    await back();
    expect(nav.path).toBe("/");
  });

  it.each([
    ["the close button", () => fireEvent.click(within(sheet()).getByRole("button", { name: "Close" }))],
    ["Escape", () => fireEvent.keyDown(document, { key: "Escape" })],
    ["a tap outside", () => fireEvent.click(sheet().parentElement!)],
    ["the app already open", () => fireEvent.click(tile(/sonarr/i))],
  ])("leaves no dead entry when closed by %s", async (_how, close) => {
    const { go } = shell();
    go("/s/sonarr");
    openSheet();
    close();
    await closed();
    expect(nav.path).toBe("/s/sonarr");
    await back();
    expect(nav.path).toBe("/");
  });

  it("with motion, closes on one back and is then seen leaving", async () => {
    const { go } = shell();
    // The shell's own answer, except for reduced motion.
    const media = window.matchMedia;
    window.matchMedia = ((query: string) => (query.includes("reduced-motion") ? { matches: false } : media(query))) as typeof media;
    go("/requests");
    openSheet();
    await back();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(nav.path).toBe("/requests");
    const picture = document.querySelector("[data-leaving-overlay]")!;
    expect(picture).toHaveAttribute("inert");
    expect(picture.querySelector(".aerie-apps-panel")).not.toBeNull();
    await waitFor(() => expect(picture).not.toBeInTheDocument());
    // Nothing is left of the sheet in the history: the next back leaves the page.
    await back();
    expect(nav.path).toBe("/");
  });

  it("ignores a second close while the first is under way", async () => {
    const { go } = shell();
    go("/s/sonarr");
    openSheet();
    const close = within(sheet()).getByRole("button", { name: "Close" });
    fireEvent.click(close);
    fireEvent.click(close);
    await closed();
    expect(nav.path).toBe("/s/sonarr");
  });

  it("still closes when going back brings no popstate", async () => {
    const { go } = shell();
    go("/s/sonarr");
    openSheet();
    const lost = vi.spyOn(window.history, "back").mockImplementation(() => {});
    fireEvent.click(within(sheet()).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), { timeout: 2000 });
    lost.mockRestore();
  });

  it("replaces the app when switching, so one back leaves it", async () => {
    const { go } = shell();
    go("/s/sonarr");
    openSheet();
    fireEvent.click(tile(/radarr/i));
    await at("/s/radarr");
    await closed();
    expect(frames()).toHaveLength(1);
    await back();
    expect(nav.path).toBe("/");
  });

  it("opens an app from a page in place of the sheet", async () => {
    shell();
    openSheet();
    fireEvent.click(tile(/radarr/i));
    await at("/s/radarr");
    expect(screen.queryByRole("dialog")).toBeNull();
    await back();
    expect(nav.path).toBe("/");
  });

  it("leaves a modified click to the browser", () => {
    shell();
    openSheet();
    fireEvent.click(tile(/radarr/i), { ctrlKey: true });
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("opens an app that can't be embedded on its launch screen", async () => {
    const { go } = shell();
    go("/s/sonarr");
    openSheet();
    fireEvent.click(tile(/plex/i));
    await at("/s/plex");
    expect(frames()).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /reload/i })).toBeNull();
    openSheet();
    expect(tile(/plex/i)).toHaveTextContent("Opens in a new tab");
  });

  it("goes back to the last page that wasn't an app", async () => {
    const { go } = shell();
    go("/status");
    go("/s/sonarr");
    // Two app entries, as a link from one app to another leaves them.
    go("/s/radarr");
    openSheet();
    fireEvent.click(within(sheet()).getByRole("button", { name: "Back to Aerie" }));
    await at("/status");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("goes to the start page when the app was the first thing open", async () => {
    window.history.replaceState(null, "", "/s/sonarr");
    nav.path = "/s/sonarr";
    shell();
    openSheet();
    fireEvent.click(within(sheet()).getByRole("button", { name: "Back to Aerie" }));
    await at("/");
  });

  it("goes away with its history entry when the window widens", async () => {
    const { go } = shell();
    go("/s/sonarr");
    openSheet();
    resize(true);
    resize(false);
    await closed();
    expect(nav.path).toBe("/s/sonarr");
  });
});

describe("the apps sheet and the way back", () => {
  it("switches apps without one", async () => {
    rememberOrigin("radarr", { href: "/requests", label: "Requests" });
    shell();
    openSheet();
    fireEvent.click(tile(/Radarr/));
    await closed();
    expect(originFor("radarr")).toBeNull();
  });
});
