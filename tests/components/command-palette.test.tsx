import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { withMotion } from "../motion";
import { act, render, screen, fireEvent, within } from "@testing-library/react";
import React from "react";
import type { Service } from "@/lib/types";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";

// ---- mocks ----------------------------------------------------------------
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const setPaletteOpen = vi.fn();
const toggleTheme = vi.fn();
const portalState = {
  paletteOpen: true,
  setPaletteOpen,
  toggleTheme,
  theme: "dark" as "dark" | "light",
  role: "admin" as "admin" | "user",
  levels: ADMIN_LEVELS as SectionLevels,
  favorites: [] as string[],
  recentApps: [] as string[],
};
vi.mock("@/components/portal/PortalProvider", () => ({
  usePortal: () => portalState,
}));

const phone = { is: false };
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => phone.is }));
vi.mock("@/components/portal/useShellNav", () => ({
  useNavSections: () => [
    { id: "requests", badge: 5, badgeLabel: "waiting" },
    { id: "library", badge: 0, badgeLabel: "waiting" },
  ],
}));

// useVisibleServices pulls in useData/usePortal/visibility — stub it with a fixed list.
const visibleServices: Service[] = [
  { id: "radarr", name: "Radarr", host: "radarr.example.com", icon: "movie", cat: "media", embeddable: true },
  { id: "sonarr", name: "Sonarr", host: "sonarr.example.com", icon: "tv", cat: "media", embeddable: false },
] as unknown as Service[];
vi.mock("@/components/hooks/useVisibleServices", () => ({
  useVisibleServices: () => visibleServices,
}));

// ServiceLogo renders an <img>/icon stack — replace with a marker to keep the DOM simple.
vi.mock("@/components/ServiceLogo", () => ({
  ServiceLogo: ({ service }: { service: Service }) => <span data-testid="svc-logo">{service.id}</span>,
}));

import { originFor, rememberOrigin } from "@/lib/embed/origin";
import { CommandPalette, SEARCH_LEAVE_MS } from "@/components/portal/CommandPalette";
import { PALETTE_DELAY_MS } from "@/components/library/usePaletteTitles";
import { onSurpriseRequest } from "@/components/views/discover/surpriseRequest";

beforeEach(() => {
  vi.clearAllMocks();
  portalState.paletteOpen = true;
  portalState.role = "admin";
  portalState.levels = ADMIN_LEVELS;
  portalState.theme = "dark";
  portalState.favorites = [];
  portalState.recentApps = [];
  phone.is = false;
  found = () => [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => ({ ok: true, json: async () => ({ items: found(url) }) })));
});
afterEach(() => vi.unstubAllGlobals());

let found: (url: string) => unknown[] = () => [];
const title = (n: number, name: string, over: object = {}) => ({ kind: "movie", serviceId: "radarr", tmdbId: n, title: name, sortTitle: name, year: 2024, state: "complete", ...over });
const type = (value: string) => fireEvent.change(screen.getByRole("combobox"), { target: { value } });
const answer = () => act(async () => void (await vi.advanceTimersByTimeAsync(PALETTE_DELAY_MS)));
const options = (group: string) => within(screen.getByRole("group", { name: group })).getAllByRole("option");
const selected = () => screen.getByRole("option", { selected: true });

function input() {
  return screen.getByPlaceholderText("Search titles, pages and apps") as HTMLInputElement;
}

describe("CommandPalette", () => {
  it("renders nothing when paletteOpen is false", () => {
    portalState.paletteOpen = false;
    const { container } = render(<CommandPalette />);
    expect(container).toBeEmptyDOMElement();
  });

  it("opens on recent apps, the pages and what can be done", () => {
    portalState.recentApps = ["sonarr", "gone"];
    portalState.favorites = ["radarr", "sonarr"];
    render(<CommandPalette />);
    expect(screen.getAllByRole("group").map((g) => g.getAttribute("aria-label"))).toEqual(["Recent apps", "Go to", "Do"]);
    // The last opened first, then pinned ones; one the person can't see is left out.
    expect(options("Recent apps").map((o) => o.textContent)).toEqual([expect.stringContaining("Sonarr"), expect.stringContaining("Radarr")]);
    expect(options("Do").map((o) => o.textContent)).toEqual([expect.stringContaining("Surprise me"), expect.stringContaining("Use the light theme")]);
    // The first page is chosen, not an app above it.
    expect(selected()).toHaveTextContent("Discover");
    // Its shortcut and the count the navigation shows.
    expect(screen.getByRole("option", { name: /Requests/ })).toHaveTextContent("5 waiting");
    expect([...selected().querySelectorAll(".kbd")].map((k) => k.textContent)).toEqual(["g", "h"]);
  });

  it("walks the recent apps side to side while nothing is typed", () => {
    portalState.recentApps = ["sonarr", "radarr"];
    render(<CommandPalette />);
    const box = screen.getByRole("combobox");
    fireEvent.keyDown(box, { key: "Home" });
    fireEvent.keyDown(box, { key: "ArrowRight" });
    expect(selected()).toHaveTextContent("Radarr");
    fireEvent.keyDown(box, { key: "ArrowLeft" });
    expect(selected()).toHaveTextContent("Sonarr");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/s/sonarr");
  });

  it("changes the theme from the menu", () => {
    portalState.theme = "light";
    render(<CommandPalette />);
    fireEvent.click(screen.getByRole("option", { name: /Use the dark theme/ }));
    expect(toggleTheme).toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(setPaletteOpen).toHaveBeenCalledWith(false);
  });

  it("asks Discover for a surprise", () => {
    const open = vi.fn();
    render(<CommandPalette />);
    fireEvent.click(screen.getByRole("option", { name: "Surprise me" }));
    expect(push).toHaveBeenCalledWith("/");
    // Asked before Discover is drawn, it waits there once.
    const stop = onSurpriseRequest(open);
    onSurpriseRequest(open)();
    expect(open).toHaveBeenCalledTimes(1);
    stop();
  });

  describe("with text", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("lists titles first, then pages, apps, actions and the two searches, with the letters marked", async () => {
      found = () => [title(1, "Radar Love")];
      render(<CommandPalette />);
      type("ra");
      await answer();
      expect(screen.getAllByRole("group").map((g) => g.getAttribute("aria-label"))).toEqual(["Titles", "Go to", "Apps", "More"]);
      expect(options("Go to")).toHaveLength(2); // "Library", "Library in numbers"
      expect(selected()).toHaveTextContent("Radar Love");
      expect(selected().querySelector("mark")).toHaveTextContent("Ra");
      expect(options("Apps")[0].querySelector("mark")).toHaveTextContent("Ra");
      fireEvent.click(screen.getByRole("option", { name: /Search Discover for “ra”/ }));
      expect(push).toHaveBeenCalledWith("/?q=ra");
    });

    it("keeps the pages and actions between the titles and the searches", async () => {
      found = () => [title(1, "Tin Moon")];
      render(<CommandPalette />);
      type("in");
      await answer();
      expect(screen.getAllByRole("group").map((g) => g.getAttribute("aria-label"))).toEqual(["Titles", "Go to", "More"]);
      type("r");
      expect(screen.getAllByRole("group").map((g) => g.getAttribute("aria-label"))).toEqual(["Go to", "Apps", "Do", "More"]);
    });

    it("leads to the library, with the words in the address", () => {
      render(<CommandPalette />);
      type("the & end");
      fireEvent.click(screen.getByRole("option", { name: /in the library/ }));
      expect(push).toHaveBeenCalledWith("/library?q=the%20%26%20end");
    });

    it("says where each title stands", async () => {
      found = () => [
        title(1, "Harb A"),
        title(2, "Harb B", { state: "partial", episodes: { have: 7, wanted: 10 } }),
        title(3, "Harb C", { state: "missing", monitored: true }),
        // Without `library` write nobody is told whether it is followed.
        title(4, "Harb D", { state: "missing" }),
        title(5, "Harb E", { state: "unreleased", poster: "/api/artwork?p=5" }),
      ];
      render(<CommandPalette />);
      type("harb");
      await answer();
      const rows = options("Titles").map((o) => o.textContent);
      expect(rows[0]).toContain("In the library");
      expect(rows[0]).toContain("Movie, 2024");
      expect(rows[1]).toContain("7 of 10 episodes");
      expect(rows[2]).toContain("On its way");
      expect(rows[3]).toContain("Not here yet");
      expect(rows[4]).toContain("Not out yet");
      const img = options("Titles")[4].querySelector("img")!;
      fireEvent.error(img);
      expect(options("Titles")[4].querySelector("img")).toBeNull();
    });

    it("shows three placeholder rows until the first answer, then the titles", async () => {
      found = () => [title(1, "Harbour Lights")];
      const { container } = render(<CommandPalette />);
      type("harb");
      expect(screen.getByRole("group", { name: "Titles" })).toBeInTheDocument();
      expect(container.querySelectorAll(".sm-placeholder")).toHaveLength(3);
      expect(screen.getByRole("status")).toHaveTextContent("Searching the library");
      await answer();
      expect(container.querySelectorAll(".sm-placeholder")).toHaveLength(0);
      expect(options("Titles")).toHaveLength(1);
      expect(selected()).toHaveTextContent("Harbour Lights");
    });

    it("keeps the old rows while it searches again, and the chosen title", async () => {
      found = (url) => (url.includes("q=harbo") ? [title(2, "Harbour B"), title(1, "Harbour A")] : [title(1, "Harbour A"), title(2, "Harbour B")]);
      const { container } = render(<CommandPalette />);
      type("harb");
      await answer();
      expect(selected()).toHaveTextContent("Harbour A");
      type("harbo");
      expect(options("Titles")).toHaveLength(2);
      expect(container.querySelector(".sm-placeholder")).toBeNull();
      await answer();
      // It moved down; the choice went with it.
      expect(options("Titles")[1]).toBe(selected());
      expect(selected()).toHaveTextContent("Harbour A");
    });

    it("drops the titles when the search can't be read", async () => {
      vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("down"))));
      const { container } = render(<CommandPalette />);
      type("harb");
      await answer();
      expect(container.querySelector(".sm-placeholder")).toBeNull();
      expect(screen.queryByRole("group", { name: "Titles" })).not.toBeInTheDocument();
    });

    it("offers no search that the person's levels can't open", async () => {
      portalState.role = "user";
      portalState.levels = { ...NO_LEVELS, requests: "read" };
      render(<CommandPalette />);
      fireEvent.change(screen.getByRole("combobox", { name: "Search pages and apps" }), { target: { value: "harb" } });
      await answer();
      expect(options("More").map((o) => o.textContent)).toEqual([expect.stringContaining("See more titles")]);
      expect(screen.queryByText(/in the library/)).not.toBeInTheDocument();
      expect(screen.queryByText("Surprise me")).not.toBeInTheDocument();
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  it("empties the field with its button, and starts fresh when opened again", () => {
    const { rerender } = render(<CommandPalette />);
    type("rad");
    // On a desktop the field stays the only tab stop.
    const clear = screen.getByRole("button", { name: "Clear" });
    expect(clear).toHaveAttribute("tabindex", "-1");
    fireEvent.click(clear);
    expect(screen.getByRole("combobox")).toHaveValue("");
    type("rad");
    portalState.paletteOpen = false;
    rerender(<CommandPalette />);
    portalState.paletteOpen = true;
    rerender(<CommandPalette />);
    expect(screen.getByRole("combobox")).toHaveValue("");
  });

  it("stays in the page while it leaves", () => {
    withMotion();
    vi.useFakeTimers();
    try {
      const { container, rerender } = render(<CommandPalette />);
      portalState.paletteOpen = false;
      rerender(<CommandPalette />);
      expect(container.firstChild).toHaveAttribute("data-leaving");
      expect(container.firstChild).toHaveAttribute("inert");
      act(() => void vi.advanceTimersByTime(SEARCH_LEAVE_MS));
      expect(container).toBeEmptyDOMElement();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("on a phone has Cancel in reach of the keyboard, and no key hints", () => {
    phone.is = true;
    vi.useFakeTimers();
    try {
      const { container } = render(<CommandPalette />);
      act(() => void vi.advanceTimersByTime(50));
      expect(container.querySelector(".kbd")).toBeNull();
      const box = screen.getByRole("combobox");
      expect(box).toHaveAttribute("placeholder", "Titles, pages, apps");
      const cancel = screen.getByRole("button", { name: "Cancel" });
      const tab = (shiftKey = false) => fireEvent.keyDown(document.activeElement!, { key: "Tab", shiftKey });
      tab();
      expect(document.activeElement).toBe(cancel);
      tab();
      expect(document.activeElement).toBe(box);
      tab(true);
      expect(document.activeElement).toBe(cancel);
      fireEvent.keyDown(cancel, { key: "Escape" });
      expect(setPaletteOpen).toHaveBeenCalledWith(false);
      setPaletteOpen.mockClear();
      fireEvent.click(cancel);
      expect(setPaletteOpen).toHaveBeenCalledWith(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the admin nav item only for admins", () => {
    render(<CommandPalette />);
    expect(screen.getByText("Settings")).toBeInTheDocument();
  });

  it("hides admin-only nav items from members", () => {
    portalState.role = "user";
    render(<CommandPalette />);
    expect(screen.queryByText("Settings")).not.toBeInTheDocument();
    // non-admin nav still present
    expect(screen.getByText("Discover")).toBeInTheDocument();
  });

  it("only offers sections the person can open", () => {
    portalState.role = "user";
    portalState.levels = NO_LEVELS;
    render(<CommandPalette />);
    const pages = screen.getByRole("group", { name: "Go to" }).querySelectorAll('[role="option"]');
    expect([...pages].map((o) => o.textContent)).toEqual([expect.stringContaining("Discover")]);
  });

  it("filters services by name (case-insensitive)", () => {
    render(<CommandPalette />);
    fireEvent.change(input(), { target: { value: "rad" } });
    expect(screen.getByRole("option", { name: "Radarr" })).toBeInTheDocument();
    expect(screen.queryByText("Sonarr")).not.toBeInTheDocument();
  });

  it("filters services by host substring", () => {
    render(<CommandPalette />);
    fireEvent.change(input(), { target: { value: "sonarr.example" } });
    expect(screen.getByRole("option", { name: "Sonarr" })).toBeInTheDocument();
    expect(screen.queryByText("Radarr")).not.toBeInTheDocument();
  });

  it("filters nav items by label", () => {
    // "Status" nav item is gone — merged into "Services". Filter by "admin" to test nav filtering.
    render(<CommandPalette />);
    fireEvent.change(input(), { target: { value: "settings" } });
    expect(screen.getByRole("option", { name: "Settings" })).toBeInTheDocument();
    expect(screen.queryByText("Discover")).not.toBeInTheDocument();
  });

  it("shows a no-matches message when nothing matches", () => {
    portalState.levels = NO_LEVELS;
    render(<CommandPalette />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "zzz-no-such-thing" } });
    expect(screen.getByText("No matches.")).toBeInTheDocument();
  });

  it("navigates to a nav href and closes on click", () => {
    // Filter to "admin" so only the Admin nav item matches (unambiguous click target).
    render(<CommandPalette />);
    fireEvent.change(input(), { target: { value: "settings" } });
    fireEvent.click(screen.getByRole("option", { name: "Settings" }));
    expect(push).toHaveBeenCalledWith("/admin");
    expect(setPaletteOpen).toHaveBeenCalledWith(false);
  });

  it("navigates to an app and closes on click", () => {
    render(<CommandPalette />);
    type("rad");
    fireEvent.click(screen.getByRole("option", { name: "Radarr" }));
    expect(push).toHaveBeenCalledWith("/s/radarr");
    expect(setPaletteOpen).toHaveBeenCalledWith(false);
  });

  it("closes when the backdrop scrim is clicked", () => {
    const { container } = render(<CommandPalette />);
    // outermost div is the scrim with the onClick={close}
    fireEvent.click(container.firstChild as Element);
    expect(setPaletteOpen).toHaveBeenCalledWith(false);
  });

  it("does not close when the inner dialog is clicked (stopPropagation)", () => {
    render(<CommandPalette />);
    fireEvent.click(input());
    expect(setPaletteOpen).not.toHaveBeenCalled();
  });

  it("focuses the input shortly after opening", () => {
    vi.useFakeTimers();
    try {
      render(<CommandPalette />);
      vi.advanceTimersByTime(50);
      expect(document.activeElement).toBe(input());
    } finally {
      vi.useRealTimers();
    }
  });

  describe("combobox / listbox semantics", () => {
    it("exposes a labelled dialog, a combobox wired to a listbox, and options", () => {
      render(<CommandPalette />);
      expect(screen.getByRole("dialog", { name: "Command palette" })).toHaveAttribute("aria-modal", "true");
      const box = screen.getByRole("combobox");
      const list = screen.getByRole("listbox");
      expect(box).toHaveAttribute("aria-expanded", "true");
      expect(box).toHaveAttribute("aria-controls", list.id);
      expect(screen.getAllByRole("option").length).toBeGreaterThan(2);
      expect(screen.getByRole("group", { name: "Go to" })).toBeInTheDocument();
      expect(screen.getByRole("group", { name: "Do" })).toBeInTheDocument();
    });

    it("moves aria-activedescendant and aria-selected with the arrow keys", () => {
      render(<CommandPalette />);
      const box = screen.getByRole("combobox");
      const opts = () => screen.getAllByRole("option");
      expect(box).toHaveAttribute("aria-activedescendant", opts()[0].id);
      expect(opts()[0]).toHaveAttribute("aria-selected", "true");
      fireEvent.keyDown(box, { key: "ArrowDown" });
      expect(box).toHaveAttribute("aria-activedescendant", opts()[1].id);
      expect(opts()[0]).toHaveAttribute("aria-selected", "false");
      fireEvent.keyDown(box, { key: "ArrowUp" });
      fireEvent.keyDown(box, { key: "ArrowUp" }); // wraps to the last option
      expect(box).toHaveAttribute("aria-activedescendant", opts()[opts().length - 1].id);
      fireEvent.keyDown(box, { key: "Home" });
      expect(box).toHaveAttribute("aria-activedescendant", opts()[0].id);
      fireEvent.keyDown(box, { key: "End" });
      expect(box).toHaveAttribute("aria-activedescendant", opts()[opts().length - 1].id);
    });

    it("Enter opens the active option and closes", () => {
      render(<CommandPalette />);
      const box = screen.getByRole("combobox");
      fireEvent.keyDown(box, { key: "ArrowDown" });
      fireEvent.keyDown(box, { key: "Enter" });
      expect(push).toHaveBeenCalledWith("/library");
      expect(setPaletteOpen).toHaveBeenCalledWith(false);
    });

    it("Escape in the input closes the palette", () => {
      render(<CommandPalette />);
      fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
      expect(setPaletteOpen).toHaveBeenCalledWith(false);
    });

    it("resets the active option to the first match when the query changes", () => {
      render(<CommandPalette />);
      const box = screen.getByRole("combobox");
      fireEvent.keyDown(box, { key: "ArrowDown" });
      fireEvent.change(box, { target: { value: "son" } });
      expect(box).toHaveAttribute("aria-activedescendant", screen.getAllByRole("option")[0].id);
    });

    it("keeps Tab inside the dialog, pulling stray focus back to the input", () => {
      render(<CommandPalette />);
      const outside = document.createElement("button");
      document.body.appendChild(outside);
      outside.focus();
      const ev = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
      window.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(input());
      outside.remove();
    });

    it("has a list that can take the focus, as it scrolls, without being a Tab stop", () => {
      render(<CommandPalette />);
      const body = screen.getByRole("listbox").parentElement!;
      expect(body.tabIndex).toBe(0);
      fireEvent.keyDown(input(), { key: "Tab" });
      expect(document.activeElement).not.toBe(body);
    });

    it("has no active descendant and is collapsed when nothing matches; Enter does nothing", () => {
      portalState.levels = NO_LEVELS;
      render(<CommandPalette />);
      const box = screen.getByRole("combobox");
      fireEvent.change(box, { target: { value: "zzz-no-such-thing" } });
      // The empty message lives outside any listbox, and aria-controls no longer points at nothing.
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      expect(box).not.toHaveAttribute("aria-controls");
      expect(box).toHaveAttribute("aria-expanded", "false");
      expect(box).not.toHaveAttribute("aria-activedescendant");
      fireEvent.keyDown(box, { key: "ArrowDown" });
      fireEvent.keyDown(box, { key: "Enter" });
      expect(push).not.toHaveBeenCalled();
    });

    it("hovering an option makes it the active one", () => {
      render(<CommandPalette />);
      const opts = screen.getAllByRole("option");
      fireEvent.mouseMove(opts[2]);
      expect(screen.getByRole("combobox")).toHaveAttribute("aria-activedescendant", opts[2].id);
    });

    it("scrolls the active option into view when the arrow keys move it", () => {
      const scrollIntoView = vi.fn();
      const original = HTMLElement.prototype.scrollIntoView;
      HTMLElement.prototype.scrollIntoView = scrollIntoView;
      try {
        render(<CommandPalette />);
        scrollIntoView.mockClear();
        fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
        expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
      } finally {
        HTMLElement.prototype.scrollIntoView = original;
      }
    });

    it("returns focus to the opener when it closes", () => {
      const opener = document.createElement("button");
      document.body.appendChild(opener);
      opener.focus();
      const { rerender } = render(<CommandPalette />);
      portalState.paletteOpen = false;
      rerender(<CommandPalette />);
      expect(document.activeElement).toBe(opener);
      opener.remove();
    });
  });

  it("switches apps without a way back", () => {
    rememberOrigin("radarr", { href: "/requests", label: "Requests" });
    render(<CommandPalette />);
    type("rad");
    fireEvent.click(screen.getByRole("option", { name: /^Radarr/ }));
    expect(push).toHaveBeenCalledWith("/s/radarr");
    expect(originFor("radarr")).toBeNull();
  });
});
