import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { DEFAULT_SECTION_LEVELS } from "@/lib/db/defaults";

// The real shell, provider, EmbedHost and ServiceView; only the page screens are stubbed.
const nav = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.path,
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/app/(portal)/actions", () => ({ signOutAction: vi.fn(), setFavoritesAction: vi.fn() }));
vi.mock("@/app/(portal)/admin/actions", () => ({ setQueueSource: vi.fn() }));
const snap = vi.hoisted(() => ({
  services: [
    {
      id: "sonarr", name: "Sonarr", cat: "stream", icon: "dns", host: "sonarr.test", scheme: "https",
      embeddable: true, active: true, keepAlive: true, version: "1", status: "up", uptime: 100, ms: 1, beats: [],
    },
  ],
  visibility: [],
  users: [],
  requests: [],
  nowPlaying: [],
}));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => snap }));
vi.mock("@/components/mobile/screens/MobileDashboard", () => ({ MobileDashboard: () => <div data-testid="m-home" /> }));
vi.mock("@/components/mobile/screens/MobileStreams", () => ({ MobileStreams: () => <div data-testid="m-streams" /> }));
vi.mock("@/components/mobile/screens/MobileRequests", () => ({ MobileRequests: () => <div data-testid="m-requests" /> }));
vi.mock("@/components/mobile/screens/MobileServices", () => ({ MobileServices: () => <div data-testid="m-services" /> }));

import { MobileShell } from "@/components/mobile/MobileShell";
import { MobileProvider } from "@/components/mobile/MobileProvider";
import { PortalProvider } from "@/components/portal/PortalProvider";

let listener: ((e: MediaQueryListEvent) => void) | null = null;
let original: typeof window.matchMedia;
function installMatchMedia(matches: boolean) {
  window.matchMedia = vi.fn(() => ({
    matches,
    addEventListener: (_t: string, cb: (e: MediaQueryListEvent) => void) => { listener = cb; },
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}
const resize = (phone: boolean) => act(() => listener?.({ matches: phone } as MediaQueryListEvent));

function shell({ phone = false, levels = ADMIN_LEVELS as SectionLevels, role = "admin" } = {}) {
  installMatchMedia(phone);
  const tree = () => (
    <PortalProvider user={{ id: "u1", name: "Ada", email: "a@x", role, levels } as never}>
      <MobileProvider initialIsMobile={phone}>
        <MobileShell>
          <div data-testid="page" />
        </MobileShell>
      </MobileProvider>
    </PortalProvider>
  );
  const view = render(tree());
  return { ...view, go: (path: string) => { nav.path = path; view.rerender(tree()); } };
}

beforeEach(() => {
  original = window.matchMedia;
  nav.path = "/";
  localStorage.clear();
});
afterEach(() => {
  window.matchMedia = original;
});

describe("shell", () => {
  it("shows the top bar and the page on desktop", () => {
    shell();
    expect(screen.getByTestId("page")).toBeInTheDocument();
    expect(screen.getByRole("main")).toContainElement(screen.getByTestId("page"));
    expect(screen.getByRole("navigation", { name: "Primary" })).toHaveClass("aerie-top-nav");
  });

  it("shows the bottom bar and the phone's dashboard screen on a phone", () => {
    nav.path = "/dashboard";
    shell({ phone: true });
    expect(screen.getByTestId("m-home")).toBeInTheDocument();
    expect(screen.queryByTestId("page")).toBeNull();
    expect(screen.getByRole("navigation", { name: "Primary" })).toHaveClass("aerie-bottom-nav");
  });

  it.each([true, false])("shows the start page itself at / (phone: %s)", (phone) => {
    shell({ phone });
    expect(screen.getByTestId("page")).toBeInTheDocument();
    expect(screen.queryByTestId("m-home")).toBeNull();
  });

  // For someone the server refused, `children` is its not-found answer. Anything else in its place
  // would turn the 404 into a 200.
  it.each([
    [true, "/dashboard", "m-home"], [false, "/dashboard", "m-home"], [true, "/status", "m-services"], [false, "/status", "m-services"],
  ])("leaves the answer to the server when a friend may not open a page (phone: %s, %s)", (phone, path, screenId) => {
    nav.path = path;
    shell({ phone, levels: DEFAULT_SECTION_LEVELS.friends, role: "user" });
    expect(screen.getByTestId("page")).toBeInTheDocument();
    expect(screen.queryByTestId(screenId)).toBeNull();
  });

  it("has a skip link to the content", () => {
    shell();
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute("href", "#aerie-content");
    expect(screen.getByRole("main")).toHaveAttribute("id", "aerie-content");
  });

  it.each([["/streams", "m-streams"], ["/requests", "m-requests"], ["/status", "m-services"], ["/services", "m-services"]])(
    "keeps the phone screen for %s",
    (path, id) => {
      nav.path = path;
      shell({ phone: true });
      expect(screen.getByTestId(id)).toBeInTheDocument();
    },
  );

  it.each(["/admin", "/library", "/status/nope"])("renders the route's own page on a phone at %s", (path) => {
    nav.path = path;
    shell({ phone: true });
    expect(screen.getByTestId("page")).toBeInTheDocument();
  });

  it("shows no phone screen for Requests to someone without any level", () => {
    nav.path = "/requests";
    shell({ phone: true, levels: NO_LEVELS, role: "user" });
    expect(screen.queryByTestId("m-requests")).toBeNull();
    expect(screen.getByTestId("page")).toBeInTheDocument();
  });

  it.each([true, false])("hides a page from an admin previewing as a member (phone: %s)", (phone) => {
    nav.path = "/dashboard";
    shell({ phone });
    fireEvent.click(screen.getByRole("button", { name: /^Account/ }));
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: /Preview as member/ }));
    expect(screen.getByRole("heading", { name: "Page not found." })).toBeInTheDocument();
    expect(screen.queryByTestId("page")).toBeNull();
  });

  it("opens all apps from the bar and closes it again", async () => {
    shell({ phone: true });
    fireEvent.click(screen.getByRole("button", { name: "Apps" }));
    expect(screen.getByRole("dialog", { name: "Apps" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    // The sheet goes with its history entry, a tick later.
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the same iframe across navigation and resizing", () => {
    nav.path = "/s/sonarr";
    const { container, go } = shell();
    const frame = container.querySelector("iframe");
    expect(frame).not.toBeNull();

    go("/requests");
    expect(container.querySelector("iframe")).toBe(frame);
    resize(true);
    expect(container.querySelector("iframe")).toBe(frame);
    go("/s/sonarr");
    // The phone shows the kept app itself, not a second copy, and drops its own bars.
    expect(container.querySelectorAll("iframe")).toHaveLength(1);
    expect(screen.queryByRole("navigation", { name: "Primary" })).toBeNull();
    resize(false);
    expect(container.querySelector("iframe")).toBe(frame);
  });

  it("opens an app on a phone below its slim bar", () => {
    nav.path = "/s/sonarr";
    const { container } = shell({ phone: true });
    expect(container.querySelectorAll("iframe")).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Sonarr" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload Sonarr" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apps" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Primary" })).toBeNull();
  });
});
