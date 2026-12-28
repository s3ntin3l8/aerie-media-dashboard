import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, renderHook, screen, fireEvent, act, waitFor } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";

// The real shell pieces together: PortalProvider, TopBar, Rail, EmbedHost and ServiceView.
const nav = vi.hoisted(() => ({ path: "/s/radarr", search: "", push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.path,
  useRouter: () => ({ push: nav.push }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));
const actions = vi.hoisted(() => ({ signOutAction: vi.fn(), setFavoritesAction: vi.fn() }));
vi.mock("@/app/(portal)/actions", () => actions);
vi.mock("@/app/(portal)/admin/actions", () => ({ setQueueSource: vi.fn() }));
const snap = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => snap.value, useSnapshotTime: () => Date.now() }));

import { PortalProvider } from "@/components/portal/PortalProvider";
import { TopBar } from "@/components/portal/TopBar";
import { Rail } from "@/components/portal/Rail";
import { useReorder } from "@/components/portal/useReorder";
import { EmbedHost } from "@/components/portal/EmbedHost";
import { ServiceViewById } from "@/components/views/Launcher";

const service = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id, name, cat: "automation", icon: "dns", host: `${id}.test`, scheme: "https", embeddable: true,
  active: true, keepAlive: true, version: "1", status: "up", uptime: 100, ms: 1, beats: [], ...over,
});
const SERVICES = [
  service("radarr", "Radarr"),
  service("sonarr", "Sonarr"),
  service("bazarr", "Bazarr", { status: "down" }),
  service("plex", "Plex", { embeddable: false, keepAlive: false, status: "unknown" }),
];

function app({ favorites = ["radarr", "sonarr", "bazarr"], levels = ADMIN_LEVELS as SectionLevels, phone = false } = {}) {
  const tree = () => (
    <PortalProvider user={{ id: "u1", name: "Ada", email: "a@x", role: "admin", levels } as never} favorites={favorites}>
      <TopBar onApps={vi.fn()} />
      <Rail onApps={vi.fn()} />
      <EmbedHost phone={phone} />
    </PortalProvider>
  );
  const view = render(tree());
  const go = (path: string, search = "") => {
    nav.path = path;
    nav.search = search;
    view.rerender(tree());
  };
  return { ...view, go };
}

const frame = (name: string) => screen.getByTitle(`${name} (embedded)`) as HTMLIFrameElement;
const rail = () => screen.getByRole("navigation", { name: "Pinned apps" });
const pins = () => Array.from(rail().querySelectorAll<HTMLAnchorElement>("a[data-pinned]"));
const order = () => pins().map((a) => a.getAttribute("href")!.slice(3));
const pin = (id: string) => pins().find((a) => a.getAttribute("href") === `/s/${id}`)!;

/** Lays the pinned icons out 56px apart, as the browser would. */
function layOut() {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const i = pins().indexOf(this as HTMLAnchorElement);
    const top = Math.max(i, 0) * 56;
    return { top, height: 44, left: 0, right: 44, width: 44, bottom: top + 44, x: 0, y: top, toJSON: () => ({}) };
  });
}
const pointer = (target: Element | Window, type: string, y: number, over: Record<string, unknown> = {}) => {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 20, clientY: y, button: 0, ...over });
  Object.defineProperty(e, "pointerId", { value: 1 });
  act(() => void target.dispatchEvent(e));
  return e;
};

beforeEach(() => {
  nav.path = "/s/radarr";
  nav.search = "";
  snap.value = { services: SERVICES, visibility: [], users: [], requests: [], nowPlaying: [] };
  actions.setFavoritesAction.mockReset().mockResolvedValue(undefined);
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});
afterEach(() => vi.restoreAllMocks());

describe("the bar around an open app", () => {
  it("names the app and offers reload, new tab and pin, with the sections still there", () => {
    app();
    expect(screen.getByRole("heading", { level: 1, name: "Radarr" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload Radarr" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Radarr in a new tab" })).toHaveAttribute("href", "https://radarr.test");
    expect(screen.getByRole("navigation", { name: "Primary" })).toBeInTheDocument();
    expect(screen.queryByText("https://radarr.test")).toBeNull();
    const unpin = screen.getByRole("button", { name: "Unpin Radarr" });
    fireEvent.click(unpin);
    expect(screen.getByRole("button", { name: "Pin Radarr" })).toBeInTheDocument();
    expect(actions.setFavoritesAction).toHaveBeenCalledWith(["sonarr", "bazarr"]);
  });

  it("has no app tools away from an app, and no reload for one that isn't embedded", () => {
    const { go } = app();
    go("/");
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByRole("link", { name: "Aerie" })).toBeInTheDocument();
    go("/s/plex");
    expect(screen.getByRole("heading", { name: "Plex" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /reload/i })).toBeNull();
  });

  it("keeps both frames when switching apps, and reloads only the current one", () => {
    const { go } = app();
    const radarr = frame("Radarr");
    go("/s/sonarr");
    const sonarr = frame("Sonarr");
    expect(frame("Radarr")).toBe(radarr);
    go("/s/radarr");
    expect(frame("Sonarr")).toBe(sonarr);
    fireEvent.click(screen.getByRole("button", { name: "Reload Radarr" }));
    expect(frame("Radarr")).not.toBe(radarr);
    expect(frame("Sonarr")).toBe(sonarr);
  });

  it("shows the open app's live sessions", () => {
    snap.value = { ...snap.value, nowPlaying: [{ id: "n1", src: "radarr", user: "Ada", title: "Salt Meridian", kind: "movie", pos: 0.1, dur: 90, paused: false }] };
    app();
    expect(screen.getByText("Salt Meridian")).toBeInTheDocument();
  });

  it("gives a kept app its own header on a phone, without remounting it", () => {
    const tree = (phone: boolean) => (
      <PortalProvider user={{ id: "u1", name: "Ada", email: "a@x", role: "admin", levels: ADMIN_LEVELS } as never}>
        <EmbedHost phone={phone} />
      </PortalProvider>
    );
    const view = render(tree(false));
    const node = frame("Radarr");
    view.rerender(tree(true));
    expect(frame("Radarr")).toBe(node);
    fireEvent.click(screen.getByRole("button", { name: "Back to Services" }));
    expect(nav.push).toHaveBeenCalledWith("/status");
  });
});

describe("a deep link into an open app", () => {
  const link = (at: string) => {
    window.history.replaceState(null, "", `/s/radarr?at=${at}`);
    return [`/s/radarr`, `at=${at}`] as const;
  };

  it("navigates the loaded frame, also when the same link is used twice", () => {
    const { go } = app();
    const node = frame("Radarr");
    const set = vi.spyOn(node, "src", "set");

    go(...link("/movie/dune"));
    expect(frame("Radarr")).toBe(node);
    expect(node.getAttribute("src")).toBe("https://radarr.test/movie/dune");
    // Used up, so the next one is news again.
    expect(window.location.search).toBe("");
    go("/s/radarr");

    go(...link("/movie/dune"));
    expect(set).toHaveBeenCalledWith("https://radarr.test/movie/dune");
    expect(frame("Radarr")).toBe(node);
    expect(window.location.search).toBe("");
  });

  it("never leaves the app's host", () => {
    const { go } = app();
    go(...link("//evil.test"));
    expect(frame("Radarr").getAttribute("src")).toBe("https://radarr.test");
  });

  it("works for an app that isn't kept", () => {
    snap.value = { ...snap.value, services: [service("radarr", "Radarr", { keepAlive: false })] };
    nav.search = "at=/movie/dune";
    render(
      <PortalProvider user={{ id: "u1", name: "Ada", email: "a@x", role: "admin", levels: ADMIN_LEVELS } as never}>
        <ServiceViewById serviceId="radarr" />
      </PortalProvider>,
    );
    expect(frame("Radarr").getAttribute("src")).toBe("https://radarr.test/movie/dune");
  });
});

describe("the app bar", () => {
  it("marks the current app and puts a dot only on one that is down, in words too", () => {
    app();
    expect(pin("radarr")).toHaveAttribute("aria-current", "page");
    expect(pin("radarr")).toHaveAccessibleName("Radarr");
    expect(pin("radarr").querySelector(".aerie-rail-down")).toBeNull();
    expect(pin("bazarr")).toHaveAccessibleName("Bazarr, not responding");
    expect(pin("bazarr").querySelector(".aerie-rail-down")).not.toBeNull();
  });

  it("shows nothing for an unknown state", () => {
    app({ favorites: ["plex"] });
    expect(pin("plex")).toHaveAccessibleName("Plex");
    expect(rail().querySelector(".aerie-rail-down")).toBeNull();
  });

  it("is absent with nothing pinned, and the top bar offers all apps beside the tools", () => {
    app({ favorites: [] });
    expect(screen.queryByRole("navigation", { name: "Pinned apps" })).toBeNull();
    expect(screen.getByRole("button", { name: "Apps" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pin Radarr" })).toBeInTheDocument();
  });

  it("names an app on hover and on keyboard focus", () => {
    app();
    const box = pin("bazarr").parentElement!;
    const tip = () => document.querySelector(".aerie-rail-tip");
    const enter = new MouseEvent("pointerover", { bubbles: true });
    Object.defineProperty(enter, "pointerType", { value: "mouse" });
    act(() => void box.dispatchEvent(enter));
    expect(tip()).toHaveTextContent("BazarrNot responding");
    fireEvent.pointerLeave(box);
    act(() => void pin("sonarr").focus());
    expect(tip()).toHaveTextContent("Sonarr");
    fireEvent.keyDown(pin("sonarr"), { key: "Escape" });
    expect(tip()).toBeNull();
  });

  it("moves an app with Alt+Arrow, announces the place and saves it, keeping pins it doesn't show", async () => {
    app({ favorites: ["radarr", "gone", "sonarr", "bazarr"], levels: NO_LEVELS });
    expect(pin("radarr")).toHaveAccessibleDescription(/press alt/i);
    pin("radarr").focus();
    await act(async () => void fireEvent.keyDown(pin("radarr"), { key: "ArrowDown", altKey: true }));
    expect(order()).toEqual(["sonarr", "radarr", "bazarr"]);
    expect(actions.setFavoritesAction).toHaveBeenCalledWith(["sonarr", "gone", "radarr", "bazarr"]);
    expect(screen.getByRole("status")).toHaveTextContent("Radarr moved to position 2 of 3.");
    await waitFor(() => expect(pin("radarr")).toHaveFocus());

    await act(async () => void fireEvent.keyDown(pin("radarr"), { key: "ArrowUp", altKey: true }));
    expect(order()).toEqual(["radarr", "sonarr", "bazarr"]);
    // Already first, and a plain arrow is left alone.
    actions.setFavoritesAction.mockClear();
    fireEvent.keyDown(pin("radarr"), { key: "ArrowUp", altKey: true });
    fireEvent.keyDown(pin("radarr"), { key: "ArrowDown" });
    expect(actions.setFavoritesAction).not.toHaveBeenCalled();
  });

  it("moves an app by dragging, without opening it", async () => {
    app();
    layOut();
    // The browser's own drag of the logo would cancel ours.
    expect(fireEvent.dragStart(pin("radarr"))).toBe(false);
    pointer(pin("radarr"), "pointerdown", 20);
    pointer(window, "pointermove", 150);
    expect(screen.getByTestId("drag-overlay")).toBeInTheDocument();
    await act(async () => void pointer(window, "pointerup", 150));
    expect(order()).toEqual(["sonarr", "bazarr", "radarr"]);
    expect(actions.setFavoritesAction).toHaveBeenCalledWith(["sonarr", "bazarr", "radarr"]);
    expect(screen.queryByTestId("drag-overlay")).toBeNull();
    expect(pointer(pin("radarr"), "click", 150, { detail: 1 }).defaultPrevented).toBe(true);
  });

  it("leaves a click a click, and forgets a drag that is cancelled", () => {
    app();
    layOut();
    pointer(pin("sonarr"), "pointerdown", 76);
    pointer(window, "pointermove", 78);
    pointer(window, "pointerup", 78);
    // next/link takes the click over: it navigates, which is what shows it wasn't swallowed.
    fireEvent.keyDown(window, { key: "a" });
    expect(screen.queryByTestId("drag-overlay")).toBeNull();

    for (const stop of ["pointercancel", "Escape"]) {
      pointer(pin("radarr"), "pointerdown", 20);
      pointer(window, "pointermove", 150);
      if (stop === "Escape") fireEvent.keyDown(window, { key: "Escape" });
      else pointer(window, stop, 150);
      expect(order()).toEqual(["radarr", "sonarr", "bazarr"]);
    }
    pointer(pin("radarr"), "pointerdown", 20, { button: 2 });
    pointer(window, "pointermove", 150);
    expect(screen.queryByTestId("drag-overlay")).toBeNull();
    expect(actions.setFavoritesAction).not.toHaveBeenCalled();
  });

  it("lets the keyboard open an app after a cancelled drag", () => {
    const { result } = renderHook(() => useReorder(["a", "b"], vi.fn()));
    const click = (detail: number) => {
      const preventDefault = vi.fn();
      result.current.onClick({ detail, preventDefault } as unknown as React.MouseEvent);
      return preventDefault.mock.calls.length > 0;
    };
    const cancelledDrag = () => {
      act(() => result.current.onPointerDown("a", { button: 0, clientX: 0, clientY: 0, pointerId: 1 } as React.PointerEvent));
      pointer(window, "pointermove", 150);
      fireEvent.keyDown(window, { key: "Escape" });
    };
    cancelledDrag();
    expect(click(0)).toBe(false); // Enter
    cancelledDrag();
    expect(click(1)).toBe(true); // the mouse button let go after Escape
  });

  it("saves once for a held key", async () => {
    app();
    await act(async () => void fireEvent.keyDown(pin("radarr"), { key: "ArrowDown", altKey: true, repeat: true }));
    expect(actions.setFavoritesAction).not.toHaveBeenCalled();
  });

  it("takes back a pin that couldn't be saved", async () => {
    actions.setFavoritesAction.mockRejectedValue(new Error("down"));
    app();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Unpin Radarr" })));
    expect(order()).toEqual(["radarr", "sonarr", "bazarr"]);
  });

  it("puts the old order back and says so when saving fails", async () => {
    actions.setFavoritesAction.mockRejectedValue(new Error("down"));
    app();
    await act(async () => void fireEvent.keyDown(pin("radarr"), { key: "ArrowDown", altKey: true }));
    expect(order()).toEqual(["radarr", "sonarr", "bazarr"]);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn’t save the new order.");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
