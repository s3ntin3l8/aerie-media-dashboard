"use client";
// ============================================================
// AERIE — EmbedHost
// ------------------------------------------------------------
// Keeps the iframes of admin-flagged keep-alive services mounted across route
// changes so switching between services preserves their in-app state instead of
// reloading. Mounted ONCE in the persistent shell (MobileShell's <main>), for
// desktop and phone alike, beside the route `children`, so the iframe DOM nodes are never remounted — only
// their visibility toggles via `display:none` (which keeps the document, timers
// and sockets alive in every major browser; remount/reparent would reload).
//
// Lazy: a service's iframe mounts the first time it's opened, then stays alive.
// Phones don't open new embeds here yet (they use MobileServiceView), but one that is
// already mounted stays, and is shown, so crossing the breakpoint never reloads it.
// ============================================================
import React, { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useData } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { ServiceView } from "@/components/views/Launcher";
import { serviceIdFromPath, nextMountedIds } from "@/lib/embed/keepAlive";

export function EmbedHost({ phone = false }: { phone?: boolean }) {
  // `services` is active-only (DataProvider chokepoint) and now carries `keepAlive`.
  const { services } = useData();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const pathId = serviceIdFromPath(pathname);
  // Deep-link path for the service currently in the URL (e.g. /s/radarr?at=/movie/x).
  const deepPath = searchParams.get("at") ?? undefined;

  // Services whose embeds should persist: embeddable + admin-flagged keep-alive.
  const keepAlive = services.filter((s) => s.embeddable && s.keepAlive);

  // Lazy mount: an embed is added the first time it's opened, then kept. Prune ids that are no
  // longer keep-alive (flag turned off, service deactivated/deleted) so they tear down + reload next time.
  // `services` is a stable reference between polls (memoized in DataProvider), so this effect only
  // re-runs on navigation or an actual data change — not every render.
  // State is lifted into PortalProvider (`keptAliveIds`) so the rail / status / launcher can reflect
  // which embeds are live right now; EmbedHost remains the sole writer.
  const { keptAliveIds: mountedIds, setKeptAliveIds: setMountedIds } = usePortal();
  // The embed to open: none on a phone unless it is already mounted.
  const openId = !phone || (pathId && mountedIds.includes(pathId)) ? pathId : null;
  const activeId = openId && keepAlive.some((s) => s.id === openId) ? openId : null;
  useEffect(() => {
    const keepIds = services.filter((s) => s.embeddable && s.keepAlive).map((s) => s.id);
    setMountedIds((prev) => nextMountedIds(prev, keepIds, openId));
  }, [openId, services, setMountedIds]);

  // Render the active embed on the SAME render it's first opened (the effect just persists it to
  // state) — avoids a one-frame blank before the iframe mounts.
  const renderIds = nextMountedIds(mountedIds, keepAlive.map((s) => s.id), activeId);

  // Hidden as a whole when not on a kept embed — an empty inset:0 layer would otherwise
  // capture clicks over Home/Status. The kept iframes inside stay alive regardless.
  return (
    <div style={{ position: "absolute", inset: 0, display: activeId ? "block" : "none" }}>
      {renderIds.map((id) => {
        const s = keepAlive.find((x) => x.id === id);
        if (!s) return null;
        return (
          <div
            key={id}
            style={{
              position: "absolute",
              inset: 0,
              display: id === activeId ? "flex" : "none",
              flexDirection: "column",
            }}
          >
            <ServiceView s={s} deepPath={id === activeId ? deepPath : undefined} phone={phone} />
          </div>
        );
      })}
    </div>
  );
}
