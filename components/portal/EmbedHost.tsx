"use client";
// ============================================================
// AERIE — EmbedHost
// ------------------------------------------------------------
// Owns every embedded app's iframe, for desktop and phone. Mounted ONCE in the persistent
// shell (MobileShell's <main>), beside the route `children`, so an iframe that stays is never
// remounted or moved: only its visibility toggles via `display:none` (which keeps the
// document, timers and sockets alive in every major browser).
//
// Lazy: an app's iframe mounts the first time it's opened. What stays after leaving it is
// decided by nextEmbedIds: desktop keeps the admin-flagged keep-alive apps, a phone keeps
// the one app opened last.
// ============================================================
import React, { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";
import { usePortal } from "@/components/portal/PortalProvider";
import { ServiceView } from "@/components/views/Launcher";
import { serviceIdFromPath, nextEmbedIds } from "@/lib/embed/keepAlive";

export function EmbedHost({ phone = false }: { phone?: boolean }) {
  const services = useVisibleServices("bare");
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const openId = serviceIdFromPath(pathname);
  // Deep-link path for the service currently in the URL (e.g. /s/radarr?at=/movie/x).
  const deepPath = searchParams.get("at") ?? undefined;

  const apps = services.filter((s) => s.embeddable);
  const activeId = apps.some((s) => s.id === openId) ? openId : null;

  // State is lifted into PortalProvider (`keptAliveIds`) so the rail, status list and apps sheet
  // can show what is mounted right now; EmbedHost remains the sole writer.
  const { keptAliveIds: mountedIds, setKeptAliveIds: setMountedIds, lastOpened } = usePortal();
  useEffect(() => {
    const embeddable = services.filter((s) => s.embeddable);
    setMountedIds((prev) => nextEmbedIds(prev, embeddable, openId, { phone, lastOpened }));
  }, [openId, services, phone, lastOpened, setMountedIds]);

  // Render the active embed on the SAME render it's first opened (the effect just persists it to
  // state), and drop what is no longer held just as early.
  const renderIds = nextEmbedIds(mountedIds, apps, openId, { phone, lastOpened });

  // Hidden as a whole when not on a kept embed — an empty inset:0 layer would otherwise
  // capture clicks over Home/Status. The kept iframes inside stay alive regardless.
  return (
    <div style={{ position: "absolute", inset: 0, display: activeId ? "block" : "none" }}>
      {renderIds.map((id) => {
        const s = apps.find((x) => x.id === id);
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
            <ServiceView s={s} deepPath={id === activeId ? deepPath : undefined} />
          </div>
        );
      })}
    </div>
  );
}
