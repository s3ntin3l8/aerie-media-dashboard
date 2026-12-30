// ============================================================
// AERIE — unified navigation config (single source of truth)
// ------------------------------------------------------------
// The top bar, the phone's bottom bar, the g-key shortcuts and the
// ⌘K palette all derive from this list, and the client-side "can this
// person open that path" check reads the same requirements. Pure and
// client-safe: it only decides what to show — the pages check again on
// the server (lib/auth/pageGuard.ts).
// ============================================================
import { atLeast, meetsAny, NO_LEVELS, type Requirement, type SectionLevels } from "@/lib/auth/sections";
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
  /** Any one of these levels opens the page. Undefined = everyone signed in. */
  requires?: readonly Requirement[];
  /** Returns true when the current pathname should make this item active. */
  isActive: (pathname: string) => boolean;
}

/** True for `base` itself and anything below it. */
const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

/** What opens /requests: one's own list, or the inbox of waiting requests. */
export const REQUESTS_ACCESS: readonly Requirement[] = [
  { section: "requests", level: "read" },
  { section: "approvals", level: "read" },
];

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
    id: "library",
    href: "/library",
    icon: "video_library",
    label: "Library",
    gKey: "l",
    requires: [{ section: "library", level: "read" }],
    // Title pages belong to it.
    isActive: (p) => under(p, "/library"),
  },
  {
    id: "requests",
    href: "/requests",
    icon: "bookmark",
    label: "Requests",
    gKey: "r",
    requires: REQUESTS_ACCESS,
    isActive: (p) => under(p, "/requests"),
  },
  {
    id: "downloads",
    href: "/downloads",
    icon: "download",
    label: "Downloads",
    gKey: "d",
    requires: [{ section: "downloads", level: "read" }],
    isActive: (p) => under(p, "/downloads"),
  },
  {
    id: "system",
    href: "/system",
    icon: "monitor_heart",
    label: "System",
    gKey: "s",
    requires: [{ section: "system", level: "write" }],
    // /status and /services server-redirect here; kept for client-side transitions.
    isActive: (p) => under(p, "/system") || p === "/status" || p === "/services",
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
  return NAV_ITEMS.filter((item) => !item.requires || meetsAny(levels, item.requires));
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
  // No section entry of its own: reached from System and the now-playing chip.
  if (under(pathname, "/streams")) return atLeast(levels, "streams", "read");
  // Reached from the Library and from System's disk warning: it changes files.
  if (under(pathname, "/library/space")) return atLeast(levels, "library", "write");
  // The followed list has no navigation entry of its own.
  if (under(pathname, "/library") || under(pathname, "/following")) return atLeast(levels, "library", "read");
  const item = NAV_ITEMS.find((i) => i.isActive(pathname));
  return !item?.requires || meetsAny(levels, item.requires);
}
