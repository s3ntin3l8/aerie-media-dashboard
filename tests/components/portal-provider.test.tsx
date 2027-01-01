import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import React from "react";

const push = vi.fn();
const path = vi.hoisted(() => ({ value: "/" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => path.value }));
const signOutAction = vi.fn();
const setFavoritesAction = vi.fn();
vi.mock("@/app/(portal)/actions", () => ({ signOutAction: () => signOutAction(), setFavoritesAction: (a: unknown) => setFavoritesAction(a) }));

vi.mock("@/app/(portal)/notifications/actions", () => ({ removeEndpointAction: vi.fn(), releaseForeignEndpointAction: vi.fn(async () => false) }));

import { PortalProvider, usePortal } from "@/components/portal/PortalProvider";
import { ADMIN_LEVELS } from "@/lib/auth/sections";
import { DEFAULT_SECTION_LEVELS } from "@/lib/db/defaults";

function Probe() {
  const p = usePortal();
  return (
    <div>
      <span data-testid="theme">{p.theme}</span>
      <span data-testid="last">{p.lastOpened ?? ""}</span>
      <span data-testid="role">{p.role}</span>
      <span data-testid="palette">{String(p.paletteOpen)}</span>
      <span data-testid="favs">{p.favorites.join(",")}</span>
      <button onClick={p.toggleTheme}>tt</button>
      <button onClick={p.toggleRole}>tr</button>
      <button onClick={() => p.toggleFavorite("radarr")}>fav</button>
      <button onClick={p.signOut}>so</button>
    </div>
  );
}

const renderAs = (role: "admin" | "user") =>
  render(
    <PortalProvider user={{ id: "u1", name: "Ada", email: "a@x", role, levels: role === "admin" ? ADMIN_LEVELS : DEFAULT_SECTION_LEVELS.friends } as never}>
      <Probe />
    </PortalProvider>,
  );

beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); path.value = "/"; });

describe("PortalProvider", () => {
  it("initializes to SSR-safe defaults, then adopts persisted prefs from localStorage on mount", () => {
    // Persisted before mount, but read via a post-mount effect (not a useState initializer) so the
    // server render and the first client render agree — this is what prevents the Rail hydration
    // mismatch (React #418). By the time RTL flushes effects, the stored values are adopted.
    localStorage.setItem("aerie.theme", "light");
    localStorage.setItem("aerie.lastService", "plex");
    renderAs("admin");
    expect(screen.getByTestId("theme").textContent).toBe("light");
    expect(screen.getByTestId("last").textContent).toBe("plex");
  });

  it("toggles theme (and persists it)", () => {
    renderAs("admin");
    const before = screen.getByTestId("theme").textContent;
    fireEvent.click(screen.getByText("tt"));
    expect(screen.getByTestId("theme").textContent).not.toBe(before);
  });

  it("lets a real admin preview the member role", () => {
    renderAs("admin");
    expect(screen.getByTestId("role").textContent).toBe("admin");
    fireEvent.click(screen.getByText("tr"));
    expect(screen.getByTestId("role").textContent).toBe("user");
  });

  it("does not let a member elevate", () => {
    renderAs("user");
    fireEvent.click(screen.getByText("tr"));
    expect(screen.getByTestId("role").textContent).toBe("user");
  });

  it("⌘K toggles the palette and Escape closes it", () => {
    renderAs("admin");
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(screen.getByTestId("palette").textContent).toBe("true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("palette").textContent).toBe("false");
  });

  it("g-then-key navigates", () => {
    renderAs("admin");
    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "s" });
    expect(push).toHaveBeenCalledWith("/system");
  });

  it("g shortcuts offer only what the person can open", () => {
    renderAs("user");
    for (const key of ["s", "a"]) {
      fireEvent.keyDown(window, { key: "g" });
      fireEvent.keyDown(window, { key });
    }
    expect(push).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "r" });
    expect(push).toHaveBeenCalledWith("/requests");
  });

  it("g shortcuts follow an admin's preview as a member", () => {
    renderAs("admin");
    fireEvent.click(screen.getByText("tr"));
    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "s" });
    expect(push).not.toHaveBeenCalled();
  });

  it("does not treat g + letter as navigation while a <select> has focus", () => {
    renderAs("admin");
    const sel = document.createElement("select");
    document.body.appendChild(sel);
    fireEvent.keyDown(sel, { key: "g" });
    fireEvent.keyDown(sel, { key: "s" });
    expect(push).not.toHaveBeenCalled();
    sel.remove();
  });

  it("does not navigate from a contenteditable element either", () => {
    renderAs("admin");
    const div = document.createElement("div");
    // jsdom doesn't implement isContentEditable; define what a browser reports.
    Object.defineProperty(div, "isContentEditable", { value: true });
    document.body.appendChild(div);
    fireEvent.keyDown(div, { key: "g" });
    fireEvent.keyDown(div, { key: "s" });
    expect(push).not.toHaveBeenCalled();
    div.remove();
  });

  it("⌘K still works while a <select> has focus", () => {
    renderAs("admin");
    const sel = document.createElement("select");
    document.body.appendChild(sel);
    fireEvent.keyDown(sel, { key: "k", metaKey: true });
    expect(screen.getByTestId("palette").textContent).toBe("true");
    sel.remove();
  });

  it("⌘D toggles the theme", () => {
    renderAs("admin");
    const before = screen.getByTestId("theme").textContent;
    fireEvent.keyDown(window, { key: "d", metaKey: true });
    expect(screen.getByTestId("theme").textContent).not.toBe(before);
  });

  it("pins a favorite and persists it; signOut calls the action", () => {
    renderAs("admin");
    fireEvent.click(screen.getByText("fav"));
    expect(screen.getByTestId("favs").textContent).toBe("radarr");
    expect(setFavoritesAction).toHaveBeenCalledWith(["radarr"]);
    fireEvent.click(screen.getByText("so"));
    expect(signOutAction).toHaveBeenCalled();
  });

  it("ends this device's notifications before signing out", async () => {
    signOutAction.mockClear();
    const unsubscribe = vi.fn().mockResolvedValue(true);
    const subscription = { endpoint: "https://push.example.com/a", unsubscribe };
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { getRegistration: async () => ({ pushManager: { getSubscription: async () => subscription } }) },
    });
    renderAs("admin");
    fireEvent.click(screen.getByText("so"));
    await waitFor(() => expect(signOutAction).toHaveBeenCalled());
    expect(unsubscribe).toHaveBeenCalled();
    Reflect.deleteProperty(navigator, "serviceWorker");
  });
});

describe("PortalProvider levels", () => {
  function Levels() {
    const p = usePortal();
    return (
      <div>
        <span data-testid="levels">{`${p.levels.requests}/${p.levels.library}/${p.levels.downloads}`}</span>
        <button onClick={p.toggleRole}>preview</button>
      </div>
    );
  }
  const renderWith = (role: "admin" | "user", levels: unknown, previewLevels?: unknown) =>
    render(
      <PortalProvider user={{ id: "u1", name: "Ada", email: "a@x", role, levels } as never} previewLevels={previewLevels as never}>
        <Levels />
      </PortalProvider>,
    );
  const shown = () => screen.getByTestId("levels").textContent;

  it("exposes a member's own levels, which preview cannot change", () => {
    renderWith("user", DEFAULT_SECTION_LEVELS.guests, ADMIN_LEVELS);
    fireEvent.click(screen.getByText("preview"));
    expect(shown()).toBe("none/none/none");
  });

  it("shows friends' levels while an admin previews as a member", () => {
    renderWith("admin", ADMIN_LEVELS, DEFAULT_SECTION_LEVELS.friends);
    expect(shown()).toBe("write/write/write");
    fireEvent.click(screen.getByText("preview"));
    expect(shown()).toBe("write/read/none");
    fireEvent.click(screen.getByText("preview"));
    expect(shown()).toBe("write/write/write");
  });

  it("previews with no access when the friends' levels weren't passed in", () => {
    renderWith("admin", ADMIN_LEVELS);
    fireEvent.click(screen.getByText("preview"));
    expect(shown()).toBe("none/none/none");
  });
});

describe("PortalProvider — the browser's colour", () => {
  it("sets it on mount where the script before the first paint never ran", () => {
    document.head.innerHTML = "";
    localStorage.setItem("aerie.theme", "light");
    renderAs("admin");
    expect(document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content).toBe("#f8fafb");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("follows every change of the theme", () => {
    const colour = () => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content;
    renderAs("admin");
    fireEvent.click(screen.getByText("tt"));
    expect(colour()).toBe("#f8fafb");
    fireEvent.click(screen.getByText("tt"));
    expect(colour()).toBe("#0b1326");
    expect(document.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1);
  });
});

describe("the recent apps", () => {
  function Recent() {
    return <span data-testid="recent">{usePortal().recentApps.join(",")}</span>;
  }
  const draw = () =>
    render(
      <PortalProvider user={{ id: "u1", name: "Ada", email: "a@x", role: "admin", levels: ADMIN_LEVELS } as never}>
        <Recent />
      </PortalProvider>,
    );

  it("puts the app on screen first and keeps four", () => {
    localStorage.setItem("aerie.recentServices", JSON.stringify(["a", "b", "plex", "c"]));
    path.value = "/s/plex";
    draw();
    expect(screen.getByTestId("recent").textContent).toBe("plex,a,b,c");
    expect(JSON.parse(localStorage.getItem("aerie.recentServices")!)).toEqual(["plex", "a", "b", "c"]);
  });

  it("drops the oldest, and reads nothing from what isn't a list", () => {
    localStorage.setItem("aerie.recentServices", JSON.stringify(["a", "b", "c", "d"]));
    path.value = "/s/e";
    draw();
    expect(screen.getByTestId("recent").textContent).toBe("e,a,b,c");
    cleanup();
    localStorage.setItem("aerie.recentServices", "{oops");
    path.value = "/";
    draw();
    expect(screen.getByTestId("recent").textContent).toBe("");
  });
});
