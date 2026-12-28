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
import { MobileDashboard } from "@/components/mobile/screens/MobileDashboard";
import { MobileStreams } from "@/components/mobile/screens/MobileStreams";
import { MobileRequests } from "@/components/mobile/screens/MobileRequests";
import { MobileServices } from "@/components/mobile/screens/MobileServices";

export function MobilePortal({ phone, children }: { phone: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  if (!phone) return <>{children}</>;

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
