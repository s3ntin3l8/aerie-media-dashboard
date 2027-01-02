"use client";
// ============================================================
// AERIE — the phone's top bar. With an app open it is the slim one:
// that app's name, reload and Apps.
// ============================================================
import React from "react";
import Link from "next/link";
import { BrandBadge } from "@/components/brand/Brand";
import { Icon } from "@/components/primitives";
import { ServiceLogo } from "@/components/ServiceLogo";
import { AppBack } from "@/components/portal/AppBack";
import { AccountMenu } from "@/components/portal/AccountMenu";
import { SimpleStatusChip } from "@/components/status/SimpleStatusChip";
import { useWatchingCount, WatchingChip } from "@/components/status/WatchingChip";
import { usePortal } from "@/components/portal/PortalProvider";
import { reloadApp } from "@/components/portal/appReload";
import type { Service } from "@/lib/types";

export function MobileAppBar({ app, onApps }: { app?: Service | null; onApps: () => void }) {
  const { setPaletteOpen } = usePortal();
  const watching = useWatchingCount() > 0;
  const apps = (
    <button type="button" className="aerie-shell-btn" aria-label="Apps" onClick={onApps}>
      <Icon name="apps" size={22} />
    </button>
  );

  // env(safe-area-inset-*) is handled by the .aerie-phone-bar class
  if (app) {
    return (
      <header className="aerie-phone-bar aerie-phone-bar--app">
        <AppBack appId={app.id} phone />
        <ServiceLogo service={app} size={32} radius={9} />
        <h1>{app.name}</h1>
        <SimpleStatusChip phone />
        {app.embeddable && (
          <button type="button" className="aerie-shell-btn" aria-label={`Reload ${app.name}`} onClick={() => reloadApp(app.id)}>
            <Icon name="refresh" size={22} />
          </button>
        )}
        {apps}
      </header>
    );
  }

  return (
    <header className="aerie-phone-bar">
      <Link href="/" className="aerie-logo">
        <BrandBadge size={26} />
        <span>Aerie</span>
      </Link>
      <span style={{ flex: 1 }} />
      <WatchingChip phone />
      <SimpleStatusChip phone brief={watching} />
      <button type="button" className="aerie-shell-btn" aria-label="Search" onClick={() => setPaletteOpen(true)}>
        <Icon name="search" size={22} />
      </button>
      {apps}
      <AccountMenu phone />
    </header>
  );
}
