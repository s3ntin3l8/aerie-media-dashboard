"use client";
// ============================================================
// AERIE — useVisibleServices
// ------------------------------------------------------------
// Encapsulates the three distinct service-visibility filter
// shapes that were copy-pasted across six call sites:
//
//   "launcher" — exclude infra category + prometheus/beszel ids
//                (metrics-only sources, not launchable) + isVisible
//                check (ServiceTiles, Launcher, CommandPalette).
//                Admins bypass the filter.
//
//   "status"   — exclude infra category + isVisible check, but
//                prometheus/beszel stay visible in the status list
//                since they're monitored services. Admins bypass.
//
//   "bare"     — only the visibility rules (rail, central
//                services, the phone's service view).
//
// Members receive a list the server already filtered (and no
// rules). Only an admin previewing as a member holds everything,
// so only then are the rules applied here, as the group "friends".
// ============================================================
import { useData } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { isVisible } from "@/lib/visibility";
import type { Service } from "@/lib/types";

export type VisibilityMode = "launcher" | "status" | "bare";

/**
 * Returns the services from the live snapshot filtered to what
 * the current user (role) is allowed to see, according to the
 * requested filter mode.
 */
export function useVisibleServices(mode: VisibilityMode): Service[] {
  const { services, visibility } = useData();
  const { role, user } = usePortal();

  const previewing = user?.role === "admin" && role !== "admin";
  const visible = previewing
    ? services
        .filter((s) => isVisible(s, { role, groups: ["friends"] }, visibility))
        // What only admins are told stays out of the preview.
        .map(({ keyRefused: _keyRefused, ...s }) => s)
    : services;

  if (mode === "bare" || role === "admin") return visible;

  // Exclude the infra category; the launcher also drops the metrics-only sources
  // (prometheus, beszel), which the status list still shows.
  return visible.filter(
    (s) => s.cat !== "infra" && (mode === "status" || (s.id !== "prometheus" && s.id !== "beszel"))
  );
}
