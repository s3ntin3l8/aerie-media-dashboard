import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import { DEFAULT_SECTION_LEVELS } from "@/lib/db/defaults";

const nav = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path, useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/app/(portal)/admin/actions", () => ({}));

const portal = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => portal.value }));
const data = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data.value, useSnapshot: (pick: (s: unknown) => unknown) => pick(data.value) }));

import { TopBar } from "@/components/portal/TopBar";
import { Rail } from "@/components/portal/Rail";
import { AllApps } from "@/components/portal/AllApps";
import { AccountMenu } from "@/components/portal/AccountMenu";
import { MobileNav } from "@/components/mobile/MobileNav";
import { MobileAppBar } from "@/components/mobile/MobileAppBar";

const service = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: id, cat: "stream", icon: "dns", host: `${id}.test`, scheme: "https",
  embeddable: true, active: true, keepAlive: false, status: "up", beats: [1, 1], ...over,
});

const friend = { role: "user", realRole: "user", levels: DEFAULT_SECTION_LEVELS.friends };
const admin = { role: "admin", realRole: "admin", levels: ADMIN_LEVELS };
const nobody = { role: "user", realRole: "user", levels: NO_LEVELS };
const as = (who: Record<string, unknown>, over: Record<string, unknown> = {}) => {
  portal.value = {
    user: { id: "u1", name: "Ada Lovelace", email: "ada@example.com" },
    theme: "dark", toggleTheme: vi.fn(), toggleRole: vi.fn(), signOut: vi.fn(),
    setPaletteOpen: vi.fn(), setModalOpen: vi.fn(),
    favorites: [], lastOpened: null, keptAliveIds: [],
    ...who, ...over,
  };
  return portal.value as Record<string, ReturnType<typeof vi.fn>>;
};

beforeEach(() => {
  nav.path = "/";
  data.value = {
    services: [service("plex"), service("sonarr", { cat: "automation", status: "down" })],
    visibility: [],
    users: [],
    requests: [{ id: "r1", status: "pending" }, { id: "r2", status: "approved" }],
  };
});

const sections = () => within(screen.getByRole("navigation", { name: "Primary" })).getAllByRole("link");
const hrefs = () => sections().map((a) => a.getAttribute("href"));

describe.each([
  ["TopBar", TopBar],
  ["MobileNav", MobileNav],
] as const)("%s sections", (_name, Bar) => {
  const draw = () => render(<Bar onApps={vi.fn()} />);

  it("offers a friend Discover, Library and Requests, without a waiting number", () => {
    as(friend);
    draw();
    expect(hrefs()).toEqual(["/", "/library", "/requests"]);
    expect(screen.queryByText("waiting")).toBeNull();
  });

  it("offers an admin every section, with the number of pending requests", () => {
    as(admin);
    draw();
    expect(hrefs()).toEqual(["/", "/library", "/requests", "/downloads", "/system"]);
    expect(sections()[2]).toHaveTextContent("1 waiting");
  });

  it("offers someone without any level only Discover", () => {
    as(nobody);
    draw();
    expect(hrefs()).toEqual(["/"]);
  });

  it("marks the active section with aria-current", () => {
    nav.path = "/requests";
    as(admin);
    draw();
    expect(sections().filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.getAttribute("href"))).toEqual(["/requests"]);
  });
});

describe("TopBar actions", () => {
  it("gives admins settings, leaving the problem count to the status chip", () => {
    as(admin);
    render(<TopBar onApps={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/admin");
  });

  it("gives friends no settings, and opens search", () => {
    const p = as(friend);
    render(<TopBar onApps={vi.fn()} />);
    expect(screen.queryByRole("link", { name: /settings/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(p.setPaletteOpen).toHaveBeenCalledWith(true);
  });

  it("offers Apps only while nothing is pinned", () => {
    const onApps = vi.fn();
    as(friend);
    const { unmount } = render(<TopBar onApps={onApps} />);
    fireEvent.click(screen.getByRole("button", { name: "Apps" }));
    expect(onApps).toHaveBeenCalled();
    unmount();
    as(friend, { favorites: ["plex"] });
    render(<TopBar onApps={onApps} />);
    expect(screen.queryByRole("button", { name: "Apps" })).toBeNull();
  });
});

describe("MobileAppBar", () => {
  it("has search, apps and the account", () => {
    const p = as(friend);
    const onApps = vi.fn();
    render(<MobileAppBar onApps={onApps} />);
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    fireEvent.click(screen.getByRole("button", { name: "Apps" }));
    expect(p.setPaletteOpen).toHaveBeenCalledWith(true);
    expect(onApps).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /account: ada lovelace/i })).toBeInTheDocument();
  });
});

describe("Rail", () => {
  it("is absent with nothing pinned, even with a last opened app", () => {
    as(friend, { lastOpened: "plex" });
    const { container } = render(<Rail onApps={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("holds the pinned apps, the last opened one and all apps — no sections", () => {
    nav.path = "/s/plex";
    const onApps = vi.fn();
    as(admin, { favorites: ["plex", "gone"], lastOpened: "sonarr" });
    render(<Rail onApps={onApps} />);
    const links = screen.getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/s/plex", "/s/sonarr"]);
    expect(links[1]).toHaveAccessibleName("sonarr, not responding, recently opened");
    expect(links[0]).toHaveAttribute("aria-current", "page");
    fireEvent.click(screen.getByRole("button", { name: "All apps" }));
    expect(onApps).toHaveBeenCalled();
  });

  it("drops pinned apps the person may not see", () => {
    // An admin previewing as a member: the only case where the browser still filters.
    as(friend, { favorites: ["sonarr"], user: { name: "Ada Lovelace", role: "admin" } });
    const { container } = render(<Rail onApps={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("AllApps", () => {
  it("lists the apps the person may see, each to /s/<id>, never /status", () => {
    as(friend, { user: { name: "Ada Lovelace", role: "admin" } });
    render(<AllApps onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog", { name: "All apps" });
    expect(within(dialog).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/s/plex"]);
  });

  it("holds the keyboard: modal while open, Tab stays inside, Escape closes, focus returns", () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();
    const p = as(admin);
    const onClose = vi.fn();
    const { unmount } = render(<AllApps onClose={onClose} />);
    expect(p.setModalOpen).toHaveBeenCalledWith(true);

    const close = screen.getByRole("button", { name: "Close" });
    const links = screen.getAllByRole("link");
    fireEvent.keyDown(document, { key: "Tab" }); // from the panel into the first stop
    expect(close).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true }); // wraps backwards
    expect(links[links.length - 1]).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab" }); // and forwards
    expect(close).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
    unmount();
    expect(p.setModalOpen).toHaveBeenLastCalledWith(false);
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it("closes from the scrim and the close button, and says so when there are none", () => {
    data.value = { ...data.value, services: [] };
    as(friend);
    const onClose = vi.fn();
    const { container } = render(<AllApps onClose={onClose} />);
    expect(screen.getByText("No apps to show yet.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(container.firstChild as Element);
    fireEvent.click(screen.getByRole("dialog"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe("AccountMenu", () => {
  const open = () => fireEvent.click(screen.getByRole("button", { name: /account: ada lovelace/i }));

  it("is closed at first and leaves modalOpen alone", () => {
    const p = as(friend);
    render(<AccountMenu />);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(p.setModalOpen).not.toHaveBeenCalled();
  });

  it("gives a friend theme and sign out", () => {
    const p = as(friend);
    render(<AccountMenu phone />);
    open();
    expect(p.setModalOpen).toHaveBeenCalledWith(true);
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
    expect(screen.queryByRole("menuitemcheckbox")).toBeNull();
    expect(screen.queryByRole("menuitem", { name: /settings/i })).toBeNull();
    fireEvent.click(screen.getByRole("menuitem", { name: /light theme/i }));
    expect(p.toggleTheme).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("menuitem", { name: /sign out/i }));
    expect(p.signOut).toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(p.setModalOpen).toHaveBeenLastCalledWith(false);
  });

  it("leads those who read the library to the series they follow", () => {
    as(friend);
    const { unmount } = render(<AccountMenu phone />);
    open();
    expect(screen.getByRole("menuitem", { name: /series you follow/i })).toHaveAttribute("href", "/following");
    fireEvent.click(screen.getByRole("menuitem", { name: /series you follow/i }));
    expect(screen.queryByRole("menu")).toBeNull();
    unmount();
    as(nobody);
    render(<AccountMenu />);
    open();
    expect(screen.queryByRole("menuitem", { name: /series you follow/i })).toBeNull();
  });

  it.each([false, true])("leads everyone to their notifications (phone: %s)", (phone) => {
    as(friend);
    render(<AccountMenu phone={phone} />);
    open();
    const item = screen.getByRole("menuitem", { name: /notifications/i });
    expect(item).toHaveAttribute("href", "/notifications");
    fireEvent.click(item);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("gives an admin the preview, and Settings on phones only", () => {
    const p = as(admin);
    const { unmount } = render(<AccountMenu phone />);
    open();
    expect(screen.getByRole("menuitem", { name: /settings/i })).toHaveAttribute("href", "/admin");
    const preview = screen.getByRole("menuitemcheckbox", { name: /preview as member/i });
    expect(preview).toHaveAttribute("aria-checked", "false");
    fireEvent.click(preview);
    expect(p.toggleRole).toHaveBeenCalled();
    unmount();
    render(<AccountMenu />);
    open();
    expect(screen.queryByRole("menuitem", { name: /settings/i })).toBeNull();
  });

  it("offers loading pinned apps in advance, off by default, but not on phones", () => {
    as(friend);
    const { unmount } = render(<AccountMenu />);
    open();
    const item = screen.getByRole("menuitemcheckbox", { name: "Load pinned apps in advance" });
    expect(item).toHaveAttribute("aria-checked", "false");
    expect(item).toHaveAccessibleDescription("Only apps set to stay open. Every app uses memory.");
    fireEvent.click(item);
    expect(item).toHaveAttribute("aria-checked", "true");
    expect(localStorage.getItem("aerie.preloadApps")).toBe("1");
    fireEvent.click(item);
    expect(item).toHaveAttribute("aria-checked", "false");
    unmount();
    render(<AccountMenu phone />);
    open();
    expect(screen.queryByRole("menuitemcheckbox", { name: "Load pinned apps in advance" })).toBeNull();
  });

  it("walks items with the arrows, and closes on Escape, outside click and Tab away", () => {
    as(admin);
    render(<AccountMenu />);
    open();
    const menu = screen.getByRole("menu");
    const items = () => [screen.getByRole("menuitem", { name: /light theme/i }), screen.getByRole("menuitem", { name: /sign out/i })];
    expect(items()[0]).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(items()[1]).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(items()[0]).toHaveFocus();
    // Other keys and a press inside the menu leave it as it is.
    fireEvent.keyDown(menu, { key: "a" });
    fireEvent.keyDown(document, { key: "a" });
    fireEvent.mouseDown(items()[0]);
    expect(items()[0]).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("button", { name: /account/i })).toHaveFocus();
    open();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
    open();
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    fireEvent.blur(screen.getByRole("menuitem", { name: /light theme/i }), { relatedTarget: outside });
    expect(screen.queryByRole("menu")).toBeNull();
    outside.remove();
  });
});
