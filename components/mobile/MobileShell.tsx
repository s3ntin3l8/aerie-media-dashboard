"use client";
// ============================================================
// AERIE — the portal shell, one tree for desktop and phone
// SSR defaults to the request's device so the server render matches
// first paint; the hook refines it after mount.
//
// EmbedHost keeps the same position in this tree whatever the width or
// the route, so a held app's iframe is never remounted: the bars and the
// rail are swapped in the slots around it. Keep the sibling order stable.
// ============================================================
import React from "react";
import { usePathname } from "next/navigation";
import { Rail } from "@/components/portal/Rail";
import { TopBar } from "@/components/portal/TopBar";
import { AllApps } from "@/components/portal/AllApps";
import { AppsSheet } from "@/components/portal/AppsSheet";
import { useAppsSheet } from "@/components/portal/useAppsSheet";
import { useCurrentApp } from "@/components/portal/useShellNav";
import { CommandPalette } from "@/components/portal/CommandPalette";
import { EmbedHost } from "@/components/portal/EmbedHost";
import { usePortal } from "@/components/portal/PortalProvider";
import { MobileAppBar } from "@/components/mobile/MobileAppBar";
import { MobileNav } from "@/components/mobile/MobileNav";
import { OfflineSupport } from "@/components/offline/OfflineSupport";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { usePageFade } from "@/components/hooks/usePageFade";
import { PortalNotFound } from "@/components/views/NotFound";
import { canOpen } from "@/lib/nav";

export function MobileShell({ children }: { children: React.ReactNode }) {
  const isMobile = useIsMobile();
  const pathname = usePathname();
  const { levels, role, realRole } = usePortal();
  const apps = useAppsSheet(pathname, isMobile);

  // An open app takes the whole phone screen below its slim bar.
  const app = useCurrentApp(pathname);
  const phoneApp = isMobile ? app : null;
  // Arriving at an app is not faded: what is seen there is its frame (EmbedHost).
  const pageRef = usePageFade(pathname, Boolean(app));
  // The server already guards the page: for someone who may not open it, `children` is the
  // not-found answer. It has to be rendered as it is (not a copy of it from here), or the response
  // keeps status 200. Only an admin previewing as a member gets a
  // real page from the server that the preview may not show.
  const allowed = canOpen(pathname, levels);
  const previewing = realRole === "admin" && role !== "admin";

  return (
    <div className="aerie-shell">
      <a className="aerie-skip" href="#aerie-content">Skip to content</a>
      {isMobile ? <MobileAppBar app={phoneApp} onApps={apps.show} /> : <TopBar onApps={apps.show} />}
      <OfflineSupport />
      <div className="aerie-shell-body">
        {!isMobile && <Rail onApps={apps.show} />}
        <main id="aerie-content" tabIndex={-1} className="aerie-shell-main">
          <div ref={pageRef} className={isMobile && !phoneApp ? "aerie-shell-page aerie-mobile-scroll" : "aerie-shell-page"}>
            {/* Switching the preview draws the page anew: what it read as the admin, an open dialog and
                a request on its way all go with it, and it reads again (useViewerUrl). */}
            <React.Fragment key={previewing ? "friend" : "own"}>{!allowed && previewing ? <PortalNotFound /> : children}</React.Fragment>
          </div>
          {/* Holds the app iframes across navigation (overlays the page on an
              embedded app; hidden otherwise). Lives here so it never remounts. */}
          <EmbedHost phone={isMobile} />
        </main>
      </div>
      {isMobile && !phoneApp && <MobileNav />}
      <CommandPalette />
      {apps.open &&
        (isMobile ? (
          <AppsSheet onClose={apps.close} onOpen={apps.openApp} onLeave={apps.leave} />
        ) : (
          <AllApps onClose={apps.close} />
        ))}
    </div>
  );
}
