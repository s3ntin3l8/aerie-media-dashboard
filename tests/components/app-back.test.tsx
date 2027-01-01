// The way back from an app to the page it was opened from, and from a title to where it was opened.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, fireEvent, cleanup } from "@testing-library/react";
import React from "react";
import { NO_LEVELS } from "@/lib/auth/sections";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push }), usePathname: () => window.location.pathname }));
const portal = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => portal.value }));
vi.mock("@/app/(portal)/actions", () => ({ setFavoritesAction: vi.fn() }));
const services = vi.hoisted(() => [
  { id: "sonarr", name: "Sonarr", host: "sonarr.test", scheme: "https", cat: "automation", icon: "dns", embeddable: true, status: "up" },
]);
vi.mock("@/components/hooks/useVisibleServices", () => ({ useVisibleServices: (_mode: string, pick: (s: object[]) => unknown = (s) => s) => pick(services) }));

import { AppBack } from "@/components/portal/AppBack";
import { AppLink } from "@/components/portal/AppLink";
import { AllApps } from "@/components/portal/AllApps";
import { Rail } from "@/components/portal/Rail";
import { TitleLink } from "@/components/title/TitleLink";
import { TitleBack } from "@/components/title/TitleBack";
import { resetLibraryMemory } from "@/components/library/memory";
import { useOpenApp } from "@/components/portal/useOpenApp";
import { forgetOrigin, originFor, pageName, rememberOrigin, titleOriginFor } from "@/lib/embed/origin";
import { forget } from "@/lib/offline/store";
import { holdNavigation } from "@/lib/navGuard";

const at = (address: string) => window.history.replaceState(null, "", address);
// jsdom can't navigate; the click's own handlers have run by then.
const stay = (e: Event) => e.preventDefault();

beforeEach(() => {
  window.sessionStorage.clear();
  resetLibraryMemory();
  nav.push.mockReset();
  at("/");
  portal.value = { levels: { ...NO_LEVELS, library: "read" }, favorites: ["sonarr"], lastOpened: null, keptAliveIds: [], setModalOpen: vi.fn(), reorderFavorites: vi.fn() };
  window.addEventListener("click", stay);
});
afterEach(() => {
  window.removeEventListener("click", stay);
  vi.restoreAllMocks();
});

function OpenSonarr({ label }: { label?: string }) {
  const openApp = useOpenApp();
  return <button onClick={() => openApp("sonarr", { at: "/series/saltwater-kin", label })}>Open in Sonarr</button>;
}

describe("the way back from an app", () => {
  it("leads from Sonarr to the title, also after the frame moved and `at` is gone", () => {
    at("/library/series/79204");
    render(<OpenSonarr label="Saltwater Kin" />);
    fireEvent.click(screen.getByRole("button", { name: "Open in Sonarr" }));
    expect(nav.push).toHaveBeenCalledWith("/s/sonarr?at=%2Fseries%2Fsaltwater-kin");
    cleanup();

    // The deep link takes `at` out, and the app adds history entries of its own.
    at("/s/sonarr?at=%2Fseries%2Fsaltwater-kin");
    at("/s/sonarr");
    window.history.pushState(null, "", "/s/sonarr");
    render(<AppBack appId="sonarr" />);
    const back = screen.getByRole("button", { name: "Back to Saltwater Kin" });
    expect(back).toHaveAttribute("title", "Back to Saltwater Kin");
    fireEvent.click(back);
    expect(nav.push).toHaveBeenLastCalledWith("/library/series/79204", { scroll: false });
    expect(screen.queryByRole("button")).toBeNull();
    expect(originFor("sonarr")).toBeNull();
  });

  it("keeps the query of the page left, named after the page", () => {
    at("/?q=salt");
    render(<AppLink app="sonarr">Watch</AppLink>);
    fireEvent.click(screen.getByRole("link"));
    expect(originFor("sonarr")).toEqual({ href: "/?q=salt", label: "Discover" });
  });

  it("is left alone by a click for a new tab", () => {
    render(<AppLink app="sonarr" at="/a b">Watch</AppLink>);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/s/sonarr?at=%2Fa%20b");
    fireEvent.click(link, { ctrlKey: true });
    fireEvent.click(link, { button: 1 });
    expect(originFor("sonarr")).toBeNull();
  });

  it("is not there after the rail or All apps switched to the app", () => {
    for (const Switcher of [() => <Rail onApps={vi.fn()} />, () => <AllApps onClose={vi.fn()} />]) {
      rememberOrigin("sonarr", { href: "/requests", label: "Requests" });
      render(
        <>
          <Switcher />
          <AppBack appId="sonarr" phone />
        </>,
      );
      expect(screen.getByRole("button", { name: "Back to Requests" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("link", { name: /Sonarr/ }));
      expect(screen.queryByRole("button", { name: /Back to/ })).toBeNull();
      cleanup();
    }
  });

  it("stays when the app already open is picked again", () => {
    rememberOrigin("sonarr", { href: "/requests", label: "Requests" });
    at("/s/sonarr");
    render(<Rail onApps={vi.fn()} />);
    fireEvent.click(screen.getByRole("link", { name: /Sonarr/ }));
    expect(originFor("sonarr")).not.toBeNull();
  });

  it("asks a page with unsaved changes first", () => {
    rememberOrigin("sonarr", { href: "/system", label: "System" });
    const release = holdNavigation(() => {});
    render(<AppBack appId="sonarr" />);
    fireEvent.click(screen.getByRole("button"));
    expect(nav.push).not.toHaveBeenCalled();
    expect(originFor("sonarr")).not.toBeNull();
    release();
  });

  it("ignores a stored address that isn't a page inside Aerie", () => {
    for (const href of ["https://evil.test/", "//evil.test", "/\\evil.test", "javascript:alert(1)", "/s/plex", "/x/../s/plex"]) {
      window.sessionStorage.setItem("aerie.appOrigin", JSON.stringify({ sonarr: { href, label: "x" } }));
      expect(originFor("sonarr"), href).toBeNull();
    }
    render(<AppBack appId="sonarr" />);
    expect(screen.queryByRole("button")).toBeNull();
    window.sessionStorage.setItem("aerie.appOrigin", "not json");
    expect(originFor("sonarr")).toBeNull();
  });

  it("forgets the way back when an app is opened from another app", () => {
    rememberOrigin("sonarr", { href: "/requests", label: "Requests" });
    at("/s/plex");
    render(<OpenSonarr />);
    fireEvent.click(screen.getByRole("button"));
    expect(originFor("sonarr")).toBeNull();
  });

  it("does not break a link when storage is unavailable", () => {
    vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
      throw new Error("denied");
    });
    render(<OpenSonarr />);
    fireEvent.click(screen.getByRole("button"));
    expect(nav.push).toHaveBeenCalled();
    expect(() => forgetOrigin("sonarr")).not.toThrow();
  });

  it("is deleted on sign-out", () => {
    rememberOrigin("sonarr", { href: "/requests", label: "Requests" });
    forget();
    expect(originFor("sonarr")).toBeNull();
  });

  it("names pages", () => {
    expect(["/", "/downloads", "/admin/services/x", "/library", "/library/movie/1", "/elsewhere"].map(pageName)).toEqual([
      "Discover", "Downloads", "Settings", "Library", "the title", "the page before",
    ]);
  });
});

describe("a title page's Back", () => {
  const back = () => screen.getByRole("link", { name: /Back$/ }).getAttribute("href");

  it("leads to the library when the title was opened directly", () => {
    render(<TitleBack path="/library/series/79204" />);
    expect(back()).toBe("/library");
  });

  it("leads to Discover when the title was opened there, and still does after an app", () => {
    at("/?q=salt");
    render(<TitleLink kind="series" tvdbId={79204}>Saltwater Kin</TitleLink>);
    fireEvent.click(screen.getByRole("link"));
    cleanup();
    at("/library/series/79204");
    render(<TitleBack path="/library/series/79204" />);
    expect(back()).toBe("/?q=salt");
    // Leaving for an app and coming back remembers nothing new for the title.
    act(() => rememberOrigin("sonarr", { href: "/library/series/79204", label: "Saltwater Kin" }));
    act(() => forgetOrigin("sonarr"));
    expect(back()).toBe("/?q=salt");
    expect(titleOriginFor("/library/series/79204")?.href).toBe("/?q=salt");
  });
});

describe("the other ways in", () => {
  const address = "/library/series/700";

  it("remember the title's opener from the library grid and Following's list", async () => {
    const { LibraryTile } = await import("@/components/library/LibraryTile");
    at("/library?kind=series");
    render(<LibraryTile entry={{ kind: "series", tvdbId: 700, title: "Show", state: "available" } as never} phone={false} />);
    fireEvent.click(screen.getByRole("link"));
    expect(titleOriginFor(address)?.href).toBe("/library?kind=series");
  });

  it("show the arrow on a phone's bar only when there is a page to go back to", () => {
    render(<AppBack appId="sonarr" phone />);
    expect(screen.queryByRole("button")).toBeNull();
    act(() => rememberOrigin("sonarr", { href: "/downloads", label: "Downloads" }));
    expect(screen.getByRole("button", { name: "Back to Downloads" })).toHaveClass("aerie-shell-btn");
  });
});
