// The mark of the top bar, the phone's bar, the library's chips and the space tabs slides to what is chosen.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS } from "@/lib/auth/sections";

const nav = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path, useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ role: "admin", realRole: "admin", levels: ADMIN_LEVELS }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => ({ services: [], requests: [] }), useSnapshot: (pick: (s: unknown) => unknown) => pick({ services: [], requests: [] }) }));
// The top bar's own neighbours of the sections are not looked at here.
vi.mock("@/components/portal/AccountMenu", () => ({ AccountMenu: () => null }));
vi.mock("@/components/status/SimpleStatusChip", () => ({ SimpleStatusChip: () => null }));
vi.mock("@/components/portal/useShellNav", async (actual) => ({
  ...(await actual<typeof import("@/components/portal/useShellNav")>()),
  useCurrentApp: () => undefined,
  useHasRail: () => true,
}));

import { MobileNav } from "@/components/mobile/MobileNav";
import { TopBar } from "@/components/portal/TopBar";
import { LibraryChips } from "@/components/library/LibraryToolbar";
import { SpaceTabList } from "@/components/space/SpaceTabs";
import { SLIDE_MS } from "@/components/portal/SlideMark";
import { withMotion } from "../motion";

const animate = vi.fn();
/** Every entry is 100px wide, one beside the other (the mark itself is first). */
const place = (name: "offsetLeft" | "offsetWidth", of: (el: HTMLElement) => number) =>
  Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get() { return of(this as HTMLElement); } });

beforeEach(() => {
  nav.path = "/";
  withMotion();
  HTMLElement.prototype.animate = animate as unknown as typeof HTMLElement.prototype.animate;
  place("offsetLeft", (el) => ([...(el.parentElement?.children ?? [])].indexOf(el) - 1) * 100);
  place("offsetWidth", () => 100);
});

afterEach(() => {
  vi.unstubAllGlobals();
  animate.mockReset();
  for (const name of ["offsetLeft", "offsetWidth", "animate"]) delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
});

const mark = (c: HTMLElement) => c.querySelector<HTMLElement>(".slide-mark")!;

describe("SlideMark", () => {
  it("lies under the current section and slides to the next one when the route changes", () => {
    const view = render(<MobileNav />);
    expect(mark(view.container).style.left).toBe("0px");
    expect(view.getByRole("navigation")).toHaveAttribute("data-marked");
    expect(animate).not.toHaveBeenCalled();
    nav.path = "/requests";
    view.rerender(<MobileNav />);
    expect(mark(view.container).style.left).toBe("200px");
    expect(animate).toHaveBeenCalledWith([{ transform: "translateX(-200px) scaleX(1)" }, { transform: "none" }], expect.objectContaining({ duration: SLIDE_MS }));
  });

  it("follows the route in the top bar", () => {
    const view = render(<TopBar onApps={vi.fn()} />);
    nav.path = "/library";
    view.rerender(<TopBar onApps={vi.fn()} />);
    expect(mark(view.container).style.left).toBe("100px");
    expect(animate).toHaveBeenCalledOnce();
  });

  it("does not move when the bar is only drawn again", () => {
    const view = render(<MobileNav />);
    view.rerender(<MobileNav />);
    expect(animate).not.toHaveBeenCalled();
  });

  it("is gone where no section is current", () => {
    nav.path = "/nowhere";
    const view = render(<MobileNav />);
    expect(mark(view.container)).not.toBeVisible();
    expect(view.getByRole("navigation")).not.toHaveAttribute("data-marked");
  });

  it("jumps with reduced motion", () => {
    vi.unstubAllGlobals();
    const view = render(<MobileNav />);
    nav.path = "/requests";
    view.rerender(<MobileNav />);
    expect(mark(view.container).style.left).toBe("200px");
    expect(animate).not.toHaveBeenCalled();
  });

  it("follows the pressed chip in the library", () => {
    const chips = (view: "all" | "movie") => <LibraryChips view={view} write={false} onView={vi.fn()} />;
    const view = render(chips("all"));
    view.rerender(chips("movie"));
    expect(mark(view.container).style.left).toBe("100px");
    expect(animate).toHaveBeenCalledOnce();
  });

  it("follows the open tab of Free up space", () => {
    const tabs = [
      { id: "optimize" as const, label: "Optimize", icon: "bolt", Component: () => null },
      { id: "people" as const, label: "People", icon: "group", Component: () => null },
    ];
    const view = render(<SpaceTabList tabs={tabs} open="optimize" />);
    view.rerender(<SpaceTabList tabs={tabs} open="people" />);
    expect(mark(view.container).style.left).toBe("100px");
    expect(animate).toHaveBeenCalledOnce();
  });
});
