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
import { useSnapshot } from "@/components/portal/DataProvider";
import { AppTools } from "@/components/portal/AppTools";
import { SlideMark } from "@/components/portal/SlideMark";
import { SimpleStatusChip } from "@/components/status/SimpleStatusChip";
import { WatchingChip } from "@/components/status/WatchingChip";
import { NowPlayingChip } from "@/components/views/NowPlayingChip";
import { useNavSections, useCurrentApp, useHasRail } from "@/components/portal/useShellNav";
import { canOpen, SETTINGS_ITEM } from "@/lib/nav";

/** Live sessions of the open app (matched on the now-playing source id, e.g. "jellyfin"). Apart from
 *  the bar, so that a moving position redraws only this. */
function AppPlaying({ appId }: { appId: string }) {
  const { levels } = usePortal();
  const sessions = useSnapshot((s) => (s.nowPlaying ?? []).filter((np) => np.src === appId));
  if (sessions.length === 0) return null;
  return (
    <span className="aerie-top-playing">
      <NowPlayingChip sessions={sessions} accent={appId === "plex" ? "var(--originator-third-party)" : "var(--primary)"} linked={canOpen("/streams", levels)} />
    </span>
  );
}

export function TopBar({ onApps }: { onApps: () => void }) {
  const pathname = usePathname();
  const { role, setPaletteOpen } = usePortal();
  const app = useCurrentApp(pathname);
  const sections = useNavSections();
  const hasRail = useHasRail();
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
        <SlideMark />
        {sections.map((item) => (
          <Link key={item.id} href={item.href} aria-current={item.isActive(pathname) ? "page" : undefined}>
            {item.label}
            {item.badge > 0 && (
              <span className="aerie-badge">
                {item.badge}
                <span className="sr-only"> {item.badgeLabel}</span>
              </span>
            )}
          </Link>
        ))}
      </nav>
      <div className="aerie-top-actions">
        {app ? <AppPlaying appId={app.id} /> : <WatchingChip />}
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
            aria-label={SETTINGS_ITEM.label}
            title={SETTINGS_ITEM.label}
            aria-current={onSettings ? "page" : undefined}
          >
            <Icon name={SETTINGS_ITEM.icon} size={22} />
          </Link>
        )}
        <AccountMenu />
      </div>
    </header>
  );
}
