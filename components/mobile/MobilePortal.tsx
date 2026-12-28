"use client";
// ============================================================
// AERIE — the pages that still have their own phone screen
// Everything else (the start page too) renders its normal route `children`, so a new page
// needs no entry here. It stays in the tree on desktop too (passing
// `children` straight through), so crossing the breakpoint doesn't
// remount a page that has no phone screen.
// ============================================================
import React from "react";
import { usePathname, useRouter } from "next/navigation";
import { usePortal } from "@/components/portal/PortalProvider";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";
import { MobileDashboard } from "@/components/mobile/screens/MobileDashboard";
import { MobileStreams } from "@/components/mobile/screens/MobileStreams";
import { MobileRequests } from "@/components/mobile/screens/MobileRequests";
import { MobileServices } from "@/components/mobile/screens/MobileServices";
import { MobileServiceView } from "@/components/mobile/screens/MobileServiceView";
import { serviceIdFromPath } from "@/lib/embed/keepAlive";
import { canOpen } from "@/lib/nav";

export function MobilePortal({ phone, children }: { phone: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { levels, keptAliveIds } = usePortal();
  const services = useVisibleServices("bare");

  if (!phone) return <>{children}</>;

  const serviceId = serviceIdFromPath(pathname);
  const app = serviceId ? services.find((s) => s.id === serviceId) : undefined;
  if (app) {
    // An app that is already mounted in EmbedHost is shown from there, state and all. That is one
    // way only until #402: an app first opened on a phone gets a new iframe after widening.
    if (app.embeddable && app.keepAlive && keptAliveIds.includes(app.id)) return null;
    return <MobileServiceView s={app} onClose={() => router.push(canOpen("/status", levels) ? "/status" : "/")} />;
  }

  switch (pathname) {
    // Admins only: MobileShell answers everyone else with the not-found page.
    case "/dashboard":
      return <MobileDashboard />;
    case "/streams":
      return <MobileStreams />;
    case "/requests":
      return <MobileRequests />;
    // /status and /services both render the merged screen (browse + health); /services
    // server-redirects to /status, this covers the client-side transition.
    case "/status":
    case "/services":
      return <MobileServices onOpen={(s) => router.push(`/s/${s.id}`)} />;
    default:
      return <>{children}</>;
  }
}
