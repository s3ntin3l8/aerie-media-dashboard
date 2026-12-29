"use client";
// ============================================================
// AERIE — the pages that still have their own phone screen
// Everything else (the start page too) renders its normal route `children`, so a new page
// needs no entry here. It stays in the tree on desktop too (passing
// `children` straight through), so crossing the breakpoint doesn't
// remount a page that has no phone screen.
// ============================================================
import React from "react";
import { usePathname } from "next/navigation";
import { MobileDashboard } from "@/components/mobile/screens/MobileDashboard";
import { MobileStreams } from "@/components/mobile/screens/MobileStreams";

export function MobilePortal({ phone, children }: { phone: boolean; children: React.ReactNode }) {
  const pathname = usePathname();

  if (!phone) return <>{children}</>;

  switch (pathname) {
    // Admins only: MobileShell answers everyone else with the not-found page.
    case "/dashboard":
      return <MobileDashboard />;
    case "/streams":
      return <MobileStreams />;
    default:
      return <>{children}</>;
  }
}
