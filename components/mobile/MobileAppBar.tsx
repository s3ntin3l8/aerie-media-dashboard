"use client";
import React from "react";
import Link from "next/link";
import { BrandBadge } from "@/components/brand/Brand";
import { Icon } from "@/components/primitives";
import { AccountMenu } from "@/components/portal/AccountMenu";
import { usePortal } from "@/components/portal/PortalProvider";

export function MobileAppBar({ onApps }: { onApps: () => void }) {
  const { setPaletteOpen } = usePortal();

  return (
    // env(safe-area-inset-*) is handled by the .aerie-app-bar class
    <header className="aerie-app-bar aerie-phone-bar">
      <Link href="/" className="aerie-logo">
        <BrandBadge size={26} />
        <span>Aerie</span>
      </Link>
      <span style={{ flex: 1 }} />
      <button type="button" className="aerie-shell-btn" aria-label="Search" onClick={() => setPaletteOpen(true)}>
        <Icon name="search" size={22} />
      </button>
      <button type="button" className="aerie-shell-btn" aria-label="Apps" onClick={onApps}>
        <Icon name="apps" size={22} />
      </button>
      <AccountMenu phone />
    </header>
  );
}
