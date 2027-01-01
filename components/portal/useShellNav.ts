"use client";
// ============================================================
// AERIE — what the shell's bars show for this person
// ============================================================
import { useSnapshot } from "@/components/portal/DataProvider";
import { useStuckCount } from "@/components/downloads/useStuckCount";
import { usePortal } from "@/components/portal/PortalProvider";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";
import { navItemsFor, type NavItem } from "@/lib/nav";
import { serviceIdFromPath } from "@/lib/embed/keepAlive";
import { atLeast, NO_LEVELS } from "@/lib/auth/sections";
import type { Service } from "@/lib/types";

/** The sections this person can open, each with its number and what that number counts. */
export function useNavSections(): (NavItem & { badge: number; badgeLabel: string })[] {
  const { levels = NO_LEVELS } = usePortal();
  // Requests to decide plus open problem reports; reports that couldn't be read count as none.
  const decides = atLeast(levels, "approvals", "read");
  const pending = useSnapshot(({ requests, issues }) => (decides ? requests.filter((r) => r.status === "pending").length + (issues?.open ?? 0) : 0));
  const stuck = useStuckCount(atLeast(levels, "downloads", "read"));
  const badges: Record<string, number> = { requests: pending, downloads: stuck };
  return navItemsFor(levels).map((item) => ({ ...item, badge: badges[item.id] ?? 0, badgeLabel: item.id === "downloads" ? "stuck" : "waiting" }));
}

/** The app open at `pathname`, if this person may see it. */
export function useCurrentApp(pathname: string): Service | null {
  const id = serviceIdFromPath(pathname);
  return useVisibleServices("bare", (visible) => visible.find((s) => s.id === id) ?? null);
}

/** The apps in the left rail: the pinned ones and the last opened one.
 *  With nothing pinned there is no rail, and the top bar offers all apps instead. */
export function useRailApps(): { pinned: Service[]; recent: Service | null; hasRail: boolean } {
  const { favorites, lastOpened } = usePortal();
  return useVisibleServices("bare", (visible) => {
    const pinned = favorites
      .map((id) => visible.find((s) => s.id === id))
      .filter((s): s is Service => s != null);
    const recent = lastOpened && !favorites.includes(lastOpened) ? (visible.find((s) => s.id === lastOpened) ?? null) : null;
    return { pinned, recent, hasRail: pinned.length > 0 };
  });
}

/** Whether there is a rail, without following what its apps do. */
export function useHasRail(): boolean {
  const { favorites } = usePortal();
  return useVisibleServices("bare", (visible) => visible.some((s) => favorites.includes(s.id)));
}
