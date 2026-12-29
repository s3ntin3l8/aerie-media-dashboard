"use client";
// ============================================================
// AERIE — desktop top bar: logo, sections, search, settings, account
// While an app is open it also carries that app's name and tools.
// ============================================================
import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/primitives";
import { BrandBadge } from "@/components/brand/Brand";
import { AccountMenu } from "@/components/portal/AccountMenu";
import { usePortal } from "@/components/portal/PortalProvider";
import { useData } from "@/components/portal/DataProvider";
import { AppTools } from "@/components/portal/AppTools";
import { SimpleStatusChip } from "@/components/status/SimpleStatusChip";
import { NowPlayingChip } from "@/components/views/NowPlayingChip";
import { useNavSections, useOpenApp, useRailApps } from "@/components/portal/useShellNav";
import { canOpen, SETTINGS_ITEM } from "@/lib/nav";

export function TopBar({ onApps }: { onApps: () => void }) {
  const pathname = usePathname();
  const { role, setPaletteOpen, levels } = usePortal();
  const { services, nowPlaying = [] } = useData();
  const app = useOpenApp(pathname);
  // Live sessions of the open app (matched on the now-playing source id, e.g. "jellyfin").
  const sessions = app ? nowPlaying.filter((np) => np.src === app.id) : [];
  const sections = useNavSections();
  const { hasRail } = useRailApps();
  const down = services.filter((s) => s.status === "down").length;
  const onSettings = SETTINGS_ITEM.isActive(pathname);

  return (
    <header className="aerie-top-bar" data-app={app ? "" : undefined}>
      <div className="aerie-top-start">
        <Link href="/" className="aerie-logo" aria-label={app ? "Aerie home" : undefined}>
          <BrandBadge />
          {!app && <span>Aerie</span>}
        </Link>
        {app && <AppTools s={app} />}
      </div>
      <nav aria-label="Primary" className="aerie-top-nav">
        {sections.map((item) => (
          <Link key={item.id} href={item.href} aria-current={item.isActive(pathname) ? "page" : undefined}>
            {item.label}
            {item.badge > 0 && (
              <span className="aerie-badge">
                {item.badge}
                <span className="sr-only"> waiting</span>
              </span>
            )}
          </Link>
        ))}
      </nav>
      <div className="aerie-top-actions">
        {sessions.length > 0 && (
          <span className="aerie-top-playing">
            <NowPlayingChip sessions={sessions} accent={app?.id === "plex" ? "var(--originator-third-party)" : "var(--primary)"} linked={canOpen("/streams", levels)} />
          </span>
        )}
        <SimpleStatusChip />
        {!hasRail && (
          <button type="button" className="aerie-shell-btn" aria-label="Apps" title="All apps" onClick={onApps}>
            <Icon name="apps" size={22} />
          </button>
        )}
        <button type="button" className="aerie-shell-btn" aria-label="Search" title="Search & commands (⌘K)" onClick={() => setPaletteOpen(true)}>
          <Icon name="search" size={22} />
        </button>
        {role === "admin" && (
          <Link
            href={SETTINGS_ITEM.href}
            className="aerie-shell-btn"
            aria-label={down > 0 ? `${SETTINGS_ITEM.label}, ${down} services down` : SETTINGS_ITEM.label}
            title={SETTINGS_ITEM.label}
            aria-current={onSettings ? "page" : undefined}
          >
            <Icon name={SETTINGS_ITEM.icon} size={22} />
            {down > 0 && <span className="aerie-badge aerie-badge--down">{down}</span>}
          </Link>
        )}
        <AccountMenu />
      </div>
    </header>
  );
}
