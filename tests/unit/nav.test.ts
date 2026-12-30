import { describe, it, expect } from "vitest";
import { NAV_ITEMS, SETTINGS_ITEM, navItemsFor, destinationsFor, canOpen } from "@/lib/nav";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import { DEFAULT_SECTION_LEVELS } from "@/lib/db/defaults";

const friend = DEFAULT_SECTION_LEVELS.friends;
const labels = (items: { label: string }[]) => items.map((i) => i.label);

describe("navItemsFor", () => {
  it("gives a friend Discover, Library and Requests", () => {
    expect(labels(navItemsFor(friend))).toEqual(["Discover", "Library", "Requests"]);
  });

  it("gives system write (an admin) System too", () => {
    expect(labels(navItemsFor(ADMIN_LEVELS))).toEqual(["Discover", "Library", "Requests", "Downloads", "System"]);
  });

  it("gives someone without any level only Discover", () => {
    expect(labels(navItemsFor(NO_LEVELS))).toEqual(["Discover"]);
    expect(labels(navItemsFor(undefined))).toEqual(["Discover"]);
  });

  it("opens Requests with `approvals` alone, for the inbox", () => {
    const approver = { ...NO_LEVELS, approvals: "read" as const };
    expect(labels(navItemsFor(approver))).toEqual(["Discover", "Requests"]);
    expect(canOpen("/requests", approver)).toBe(true);
  });

  it("needs write, not read, on system", () => {
    expect(labels(navItemsFor({ ...NO_LEVELS, system: "read" }))).toEqual(["Discover"]);
  });

  it("lists no page that doesn't exist yet", () => {
    expect(NAV_ITEMS.map((i) => i.href)).toEqual(["/", "/library", "/requests", "/downloads", "/system"]);
  });
});

describe("destinationsFor", () => {
  it("adds Settings for admins only", () => {
    expect(destinationsFor(ADMIN_LEVELS, "admin")).toContain(SETTINGS_ITEM);
    expect(destinationsFor(ADMIN_LEVELS, "user")).not.toContain(SETTINGS_ITEM);
  });
});

describe("canOpen", () => {
  it.each(["/requests", "/downloads", "/system", "/status", "/services", "/streams", "/streams/1"])("refuses %s without the level", (path) => {
    expect(canOpen(path, NO_LEVELS)).toBe(false);
    expect(canOpen(path, ADMIN_LEVELS)).toBe(true);
  });

  it.each(["/", "/s/plex", "/admin", "/requestsfoo", "/nope"])("leaves %s to the page itself", (path) => {
    expect(canOpen(path)).toBe(true);
  });
});

describe("free up space", () => {
  it("needs library write, not read", () => {
    expect(canOpen("/library/space", { ...NO_LEVELS, library: "read" })).toBe(false);
    expect(canOpen("/library/space", { ...NO_LEVELS, library: "write" })).toBe(true);
  });
});

describe("title pages", () => {
  it("need library read, and belong to Library", () => {
    expect(canOpen("/library/movie/9104", { ...NO_LEVELS, library: "read" })).toBe(true);
    expect(canOpen("/library/series/79201", { ...NO_LEVELS, requests: "write" })).toBe(false);
    expect(canOpen("/following", { ...NO_LEVELS, library: "read" })).toBe(true);
    expect(canOpen("/following", NO_LEVELS)).toBe(false);
    const library = navItemsFor({ ...NO_LEVELS, library: "read" }).find((i) => i.href === "/library")!;
    expect(library.isActive("/library/movie/9104")).toBe(true);
    expect(library.isActive("/following")).toBe(false);
  });
});

describe("the streams page", () => {
  it("needs streams read, whatever the system level", () => {
    expect(canOpen("/streams", { ...NO_LEVELS, streams: "read" })).toBe(true);
    expect(canOpen("/streams", { ...NO_LEVELS, system: "write" })).toBe(false);
  });
});

describe("the plain status page", () => {
  it("needs only system read, unlike the services page above it", () => {
    const reader = { ...NO_LEVELS, system: "read" as const };
    expect(canOpen("/status/simple", reader)).toBe(true);
    expect(canOpen("/status", reader)).toBe(false);
    expect(canOpen("/status/simple", NO_LEVELS)).toBe(false);
  });
});

describe("active section", () => {
  const item = (id: string) => NAV_ITEMS.find((i) => i.id === id)!;

  it("matches a section and what is below it", () => {
    expect(item("home").isActive("/")).toBe(true);
    expect(item("home").isActive("/streams")).toBe(false);
    expect(item("requests").isActive("/requests/1")).toBe(true);
    expect(item("system").isActive("/services")).toBe(true);
    expect(item("system").isActive("/status")).toBe(true);
    expect(item("system").isActive("/status/simple")).toBe(false);
    expect(SETTINGS_ITEM.isActive("/admin/x")).toBe(true);
  });

  it("marks no section while an app is open", () => {
    expect(NAV_ITEMS.some((i) => i.isActive("/s/plex"))).toBe(false);
  });
});
