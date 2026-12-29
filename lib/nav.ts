// ============================================================
// AERIE — unified navigation config (single source of truth)
// ------------------------------------------------------------
// The top bar, the phone's bottom bar, the g-key shortcuts and the
// ⌘K palette all derive from this list, and the client-side "can this
// person open that path" check reads the same requirements. Pure and
// client-safe: it only decides what to show — the pages check again on
// the server (lib/auth/pageGuard.ts).
// ============================================================
import { atLeast, NO_LEVELS, type Level, type Section, type SectionLevels } from "@/lib/auth/sections";
import type { Role } from "@/lib/types";

export interface NavItem {
  /** Stable id used to key renderers and identify active state. */
  id: string;
  /** Route href. */
  href: string;
  /** Material Symbol name. */
  icon: string;
  /** Display label. */
  label: string;
  /**
   * g-key chord shortcut (press `g`, then this key within 800ms).
   * Undefined = no keyboard shortcut.
   */
  gKey?: string;
  /** The section level needed to open the page. Undefined = everyone signed in. */
  requires?: { section: Section; level: Level };
  /** Returns true when the current pathname should make this item active. */
  isActive: (pathname: string) => boolean;
}

/** True for `base` itself and anything below it. */
const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

// Library (`library` read), Downloads (`downloads` read) and System (`system` write) join
// when their pages exist. Until then Services and Streams stay reachable for `system` write.
export const NAV_ITEMS: NavItem[] = [
  {
    id: "home",
    href: "/",
    icon: "explore",
    label: "Discover",
    gKey: "h",
    isActive: (p) => p === "/",
  },
  {
    id: "requests",
    href: "/requests",
    icon: "bookmark",
    label: "Requests",
    gKey: "r",
    requires: { section: "requests", level: "read" },
    isActive: (p) => under(p, "/requests"),
  },
  {
    id: "status",
    href: "/status",
    icon: "monitor_heart",
    label: "Services",
    gKey: "s",
    requires: { section: "system", level: "write" },
    // /services server-redirects to /status; kept for client-side transitions.
    isActive: (p) => under(p, "/status") || p === "/services",
  },
  {
    id: "streams",
    href: "/streams",
    icon: "play_circle",
    label: "Streams",
    requires: { section: "system", level: "write" },
    isActive: (p) => under(p, "/streams"),
  },
];

/** Admin settings: not a section, shown to admins only. */
export const SETTINGS_ITEM: NavItem = {
  id: "admin",
  href: "/admin",
  icon: "tune",
  label: "Settings",
  gKey: "a",
  isActive: (p) => under(p, "/admin"),
};

/** The sections this person can open, in navigation order. */
export function navItemsFor(levels: Readonly<SectionLevels> = NO_LEVELS): NavItem[] {
  return NAV_ITEMS.filter((item) => !item.requires || atLeast(levels, item.requires.section, item.requires.level));
}

/** Sections plus Settings for admins — what shortcuts and the palette offer. */
export function destinationsFor(levels: Readonly<SectionLevels> | undefined, role: Role): NavItem[] {
  const sections = navItemsFor(levels);
  return role === "admin" ? [...sections, SETTINGS_ITEM] : sections;
}

/** The widget dashboard. Not a section: admins only, reached from the account menu. */
export const DASHBOARD_ITEM = { href: "/dashboard", icon: "dashboard", label: "Dashboard" } as const;

/** False when `pathname` belongs to a section this person may not open. With `role`, the dashboard too. */
export function canOpen(pathname: string, levels: Readonly<SectionLevels> = NO_LEVELS, role?: Role): boolean {
  if (role && role !== "admin" && under(pathname, DASHBOARD_ITEM.href)) return false;
  // The plain status lies under /status, but reading it is enough.
  if (under(pathname, "/status/simple")) return atLeast(levels, "system", "read");
  const item = NAV_ITEMS.find((i) => i.isActive(pathname));
  return !item?.requires || atLeast(levels, item.requires.section, item.requires.level);
}
