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
//
// With "Load pinned apps in advance" on, usePreloadQueue also mounts the pinned keep-alive
// apps, hidden. Until such an app is opened it is `unopened`: it loads without the sign-in
// time limit and is dropped on a phone.
// ============================================================
import React, { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";
import { usePortal } from "@/components/portal/PortalProvider";
import { usePreloadApps } from "@/components/portal/preloadSetting";
import { usePreloadQueue } from "@/components/portal/usePreloadQueue";
import { useFocusGuard } from "@/components/portal/useFocusGuard";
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
  const { keptAliveIds: mountedIds, setKeptAliveIds: setMountedIds, lastOpened, favorites } = usePortal();
  const [unopened, setUnopened] = useState<string[]>([]);
  useEffect(() => {
    const embeddable = services.filter((s) => s.embeddable);
    setMountedIds((prev) => nextEmbedIds(prev, embeddable, openId, { phone, lastOpened, unopened }));
  }, [openId, services, phone, lastOpened, unopened, setMountedIds]);
  useEffect(() => {
    setUnopened((prev) => {
      const next = phone ? [] : prev.filter((id) => id !== openId);
      return next.length === prev.length ? prev : next;
    });
  }, [openId, phone]);

  // Render the active embed on the SAME render it's first opened (the effect just persists it to
  // state), and drop what is no longer held just as early.
  const renderIds = nextEmbedIds(mountedIds, apps, openId, { phone, lastOpened, unopened });

  const pinned = favorites.flatMap((id) => apps.filter((s) => s.id === id && s.keepAlive));
  const { onLoaded } = usePreloadQueue({
    enabled: usePreloadApps() && !phone,
    openId: activeId,
    pinned: pinned.map((s) => s.id),
    waiting: pinned.filter((s) => s.status !== "down" && !renderIds.includes(s.id)).map((s) => s.id),
    start: (id) => {
      setUnopened((prev) => [...prev, id]);
      // At the end: moving an iframe in the DOM would reload it.
      setMountedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    },
  });

  useFocusGuard(renderIds.some((id) => id !== activeId));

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
            data-app-hidden={id !== activeId || undefined}
            style={{
              position: "absolute",
              inset: 0,
              display: id === activeId ? "flex" : "none",
              flexDirection: "column",
            }}
          >
            <ServiceView
              s={s}
              deepPath={id === activeId ? deepPath : undefined}
              background={id !== activeId && unopened.includes(id)}
              onLoaded={onLoaded}
            />
          </div>
        );
      })}
    </div>
  );
}
