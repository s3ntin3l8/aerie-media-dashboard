"use client";
// ============================================================
// AERIE — the portal shell, one tree for desktop and phone
// SSR defaults to the request's device so the server render matches
// first paint; the hook refines it after mount.
//
// EmbedHost keeps the same position in this tree whatever the width or
// the route, so a kept app's iframe is never remounted: the bars and the
// rail are swapped in the slots around it. Keep the sibling order stable.
// ============================================================
import React, { useState } from "react";
import { usePathname } from "next/navigation";
import { Rail } from "@/components/portal/Rail";
import { TopBar } from "@/components/portal/TopBar";
import { AllApps } from "@/components/portal/AllApps";
import { CommandPalette } from "@/components/portal/CommandPalette";
import { EmbedHost } from "@/components/portal/EmbedHost";
import { usePortal } from "@/components/portal/PortalProvider";
import { useData } from "@/components/portal/DataProvider";
import { MobileAppBar } from "@/components/mobile/MobileAppBar";
import { MobileNav } from "@/components/mobile/MobileNav";
import { MobilePortal } from "@/components/mobile/MobilePortal";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { PortalNotFound } from "@/components/views/NotFound";
import { serviceIdFromPath } from "@/lib/embed/keepAlive";
import { canOpen } from "@/lib/nav";

export function MobileShell({ children }: { children: React.ReactNode }) {
  const isMobile = useIsMobile();
  const pathname = usePathname();
  const { levels, role } = usePortal();
  const { services } = useData();
  const [appsOpen, setAppsOpen] = useState(false);
  const openApps = () => setAppsOpen(true);

  // An open app takes the whole phone screen; its own header has the way back.
  const serviceId = serviceIdFromPath(pathname);
  const fullscreen = isMobile && services.some((s) => s.id === serviceId);
  // The server already guards direct links. This makes the screens a phone renders itself,
  // and an admin's preview as a member, answer the same way.
  const allowed = canOpen(pathname, levels, role);

  return (
    <div className="aerie-shell">
      <a className="aerie-skip" href="#aerie-content">Skip to content</a>
      {fullscreen ? null : isMobile ? <MobileAppBar onApps={openApps} /> : <TopBar onApps={openApps} />}
      <div className="aerie-shell-body">
        {!isMobile && <Rail onApps={openApps} />}
        <main id="aerie-content" tabIndex={-1} className="aerie-shell-main">
          <div className={isMobile ? "aerie-shell-page aerie-mobile-scroll" : "aerie-shell-page"}>
            {allowed ? <MobilePortal phone={isMobile}>{children}</MobilePortal> : <PortalNotFound />}
          </div>
          {/* Persists keep-alive service iframes across navigation (overlays the page when on a
              kept embed; hidden otherwise). Lives here so it never remounts. */}
          <EmbedHost phone={isMobile} />
        </main>
      </div>
      {isMobile && !fullscreen && <MobileNav />}
      <CommandPalette />
      {appsOpen && <AllApps onClose={() => setAppsOpen(false)} />}
    </div>
  );
}
