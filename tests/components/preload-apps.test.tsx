import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import React from "react";

const nav = vi.hoisted(() => ({ path: "/", search: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(nav.search),
}));
const data = vi.hoisted(() => ({ services: [] as unknown[] }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data, useSnapshot: (pick: (s: unknown) => unknown) => pick(data) }));
const portal = vi.hoisted(() => ({ favorites: [] as string[], lastOpened: null as string | null, mounted: [] as string[] }));
vi.mock("@/components/portal/PortalProvider", async () => {
  const React = await import("react");
  return {
    usePortal: () => {
      const [keptAliveIds, setKeptAliveIds] = React.useState<string[]>([]);
      React.useEffect(() => {
        portal.mounted = keptAliveIds;
      }, [keptAliveIds]);
      return { keptAliveIds, setKeptAliveIds, ...portal, role: "admin", user: { role: "admin" } };
    },
  };
});
// The load event of the real iframe is a button here.
vi.mock("@/components/views/Launcher", () => ({
  ServiceView: ({ s, background, onLoaded }: { s: { id: string }; background: boolean; onLoaded: (id: string) => void }) => (
    <button data-testid={`sv-${s.id}`} data-background={String(background)} onClick={() => onLoaded(s.id)} />
  ),
}));

import { EmbedHost } from "@/components/portal/EmbedHost";
import { setPreloadApps } from "@/components/portal/preloadSetting";
import { PRELOAD_DELAY_MS, PRELOAD_IDLE_FALLBACK_MS, PRELOAD_TIMEOUT_MS } from "@/components/portal/usePreloadQueue";

const svc = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: id, host: `${id}.test`, scheme: "https", embeddable: true, keepAlive: true, status: "up", ...over,
});

const IDLE = PRELOAD_IDLE_FALLBACK_MS;
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const app = (id: string) => screen.queryByTestId(`sv-${id}`);
const mounted = () => screen.queryAllByTestId(/^sv-/).map((e) => e.dataset.testid!.slice(3));
const load = (id: string) => fireEvent.click(screen.getByTestId(`sv-${id}`));

let hidden = false;
let connection: (EventTarget & { saveData?: boolean }) | undefined;
const setHidden = (value: boolean) => {
  hidden = value;
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
};

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  nav.path = "/";
  hidden = false;
  connection = undefined;
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  Object.defineProperty(navigator, "connection", { configurable: true, get: () => connection });
  data.services = [svc("a"), svc("b"), svc("c"), svc("plain", { keepAlive: false }), svc("down", { status: "down" }), svc("out", { embeddable: false })];
  portal.favorites = ["c", "plain", "down", "out", "gone", "a", "b"];
  setPreloadApps(true);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (document as { hidden?: boolean }).hidden;
  delete (navigator as { connection?: unknown }).connection;
  delete (document as { readyState?: string }).readyState;
});

describe("loading pinned apps in advance", () => {
  it("starts 5 s after the page loaded, then one after another in the order of the rail", () => {
    render(<EmbedHost />);
    wait(PRELOAD_DELAY_MS - 1);
    expect(mounted()).toEqual([]);
    wait(1);
    wait(IDLE);
    expect(mounted()).toEqual(["c"]);
    expect(app("c")).toHaveAttribute("data-background", "true");
    expect(app("c")!.parentElement).toHaveStyle({ display: "none" });
    expect(app("c")!.parentElement).toHaveAttribute("data-app-hidden");
    wait(IDLE);
    expect(mounted()).toEqual(["c"]);
    load("c");
    wait(IDLE);
    expect(mounted()).toEqual(["c", "a"]);
    load("a");
    wait(IDLE);
    load("b");
    wait(PRELOAD_TIMEOUT_MS);
    // Not kept alive, down, not embeddable or unknown: never loaded in advance.
    expect(mounted()).toEqual(["c", "a", "b"]);
    expect(portal.mounted).toEqual(["c", "a", "b"]);
  });

  it("waits for the page to have finished loading", () => {
    Object.defineProperty(document, "readyState", { configurable: true, get: () => "interactive" });
    render(<EmbedHost />);
    wait(60_000);
    expect(mounted()).toEqual([]);
    act(() => void window.dispatchEvent(new Event("load")));
    wait(PRELOAD_DELAY_MS);
    wait(IDLE);
    expect(mounted()).toEqual(["c"]);
  });

  it("starts an app only when the browser is idle", () => {
    let idle: (() => void) | undefined;
    const cancel = vi.fn();
    vi.stubGlobal("requestIdleCallback", (fn: () => void) => ((idle = fn), 7));
    vi.stubGlobal("cancelIdleCallback", cancel);
    const { unmount } = render(<EmbedHost />);
    wait(60_000);
    expect(mounted()).toEqual([]);
    act(() => idle!());
    expect(mounted()).toEqual(["c"]);
    load("c");
    unmount();
    expect(cancel).toHaveBeenCalledWith(7);
  });

  it("moves on after 15 s when an app never loads", () => {
    render(<EmbedHost />);
    wait(PRELOAD_DELAY_MS);
    wait(IDLE);
    wait(PRELOAD_TIMEOUT_MS - 1);
    expect(mounted()).toEqual(["c"]);
    wait(1);
    wait(IDLE);
    expect(mounted()).toEqual(["c", "a"]);
  });

  it("starts nothing while the tab is hidden, and goes on when it is visible again", () => {
    hidden = true;
    render(<EmbedHost />);
    wait(60_000);
    expect(mounted()).toEqual([]);
    setHidden(false);
    wait(IDLE);
    expect(mounted()).toEqual(["c"]);
    setHidden(true);
    load("c");
    wait(60_000);
    expect(mounted()).toEqual(["c"]);
    setHidden(false);
    wait(IDLE);
    expect(mounted()).toEqual(["c", "a"]);
  });

  it("starts nothing while data is being saved", () => {
    connection = Object.assign(new EventTarget(), { saveData: true });
    render(<EmbedHost />);
    wait(60_000);
    expect(mounted()).toEqual([]);
    connection.saveData = false;
    act(() => void connection!.dispatchEvent(new Event("change")));
    wait(IDLE);
    expect(mounted()).toEqual(["c"]);
  });

  it("does nothing when the setting is off, and stops when it is switched off", () => {
    setPreloadApps(false);
    render(<EmbedHost />);
    wait(60_000);
    expect(mounted()).toEqual([]);
    act(() => setPreloadApps(true));
    wait(IDLE);
    expect(mounted()).toEqual(["c"]);
    act(() => setPreloadApps(false));
    load("c");
    wait(60_000);
    // What is loaded stays.
    expect(mounted()).toEqual(["c"]);
  });

  it("does nothing on a phone, and drops what was never opened when the window narrows", () => {
    const { rerender } = render(<EmbedHost phone />);
    wait(60_000);
    expect(mounted()).toEqual([]);
    nav.path = "/s/b";
    rerender(<EmbedHost />);
    load("b");
    wait(IDLE);
    expect(mounted()).toEqual(["b", "c"]);
    nav.path = "/";
    portal.lastOpened = "b";
    rerender(<EmbedHost phone />);
    expect(mounted()).toEqual(["b"]);
    wait(60_000);
    expect(mounted()).toEqual(["b"]);
    expect(portal.mounted).toEqual(["b"]);
    portal.lastOpened = null;
  });

  it("holds nothing on a phone when everything was only loaded in advance", () => {
    const { rerender } = render(<EmbedHost />);
    wait(PRELOAD_DELAY_MS);
    wait(IDLE);
    load("c");
    rerender(<EmbedHost phone />);
    expect(mounted()).toEqual([]);
    expect(portal.mounted).toEqual([]);
  });

  it("mounts a waiting app as soon as it is opened, and goes on behind it", () => {
    const { rerender } = render(<EmbedHost />);
    wait(PRELOAD_DELAY_MS);
    wait(IDLE);
    load("c");
    nav.path = "/s/b";
    rerender(<EmbedHost />);
    expect(app("b")).toHaveAttribute("data-background", "false");
    expect(app("b")!.parentElement).not.toHaveAttribute("data-app-hidden");
    wait(IDLE);
    expect(app("a")).toBeNull();
    load("b");
    wait(IDLE);
    expect(mounted()).toEqual(["c", "b", "a"]);
  });

  it("gives an app opened while it loads in advance the full 15 s from then", () => {
    const { rerender } = render(<EmbedHost />);
    wait(PRELOAD_DELAY_MS);
    wait(IDLE);
    wait(PRELOAD_TIMEOUT_MS - 1_000);
    nav.path = "/s/c";
    rerender(<EmbedHost />);
    wait(PRELOAD_TIMEOUT_MS - 1);
    expect(mounted()).toEqual(["c"]);
    wait(1);
    wait(IDLE);
    expect(mounted()).toEqual(["c", "a"]);
  });

  it("shows the iframe that is loading in advance, and leaves it opened afterwards", () => {
    const { rerender } = render(<EmbedHost />);
    wait(PRELOAD_DELAY_MS);
    wait(IDLE);
    const frame = app("c");
    nav.path = "/s/c";
    rerender(<EmbedHost />);
    expect(app("c")).toBe(frame);
    expect(frame).toHaveAttribute("data-background", "false");
    nav.path = "/";
    rerender(<EmbedHost />);
    expect(app("c")).toBe(frame);
    expect(frame).toHaveAttribute("data-background", "false");
    // Now it counts as opened: a phone holds it.
    rerender(<EmbedHost phone />);
    expect(mounted()).toEqual(["c"]);
  });
});
