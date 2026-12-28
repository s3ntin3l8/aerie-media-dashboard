"use client";
// ============================================================
// AERIE — the app rail: pinned apps, the last opened one, all apps
// Sections live in the top bar. With nothing pinned there is no rail.
// ============================================================
import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, RailTip, StatusDot } from "@/components/primitives";
import { ServiceLogo } from "@/components/ServiceLogo";
import { KeepAliveCell } from "@/components/views/shared";
import { usePortal } from "@/components/portal/PortalProvider";
import { useRailApps } from "@/components/portal/useShellNav";
import type { Service } from "@/lib/types";

// A pinned-favorite (or last-opened "recent") service: same 40×40 active-aware
// button as RailNav, but renders the service's brand logo so it reads as distinct
// from the nav icons. `recent` adds a small history corner badge so a transient
// jump-back slot is visually distinguishable from a deliberate pin.
function RailServiceNav({ s, active, recent = false, live = false }: { s: Service; active: boolean; recent?: boolean; live?: boolean }) {
  const tip = recent
    ? `${s.name} — recently opened`
    : s.embeddable && s.keepAlive
      ? `${s.name} — ${live ? "kept alive (live)" : "keep-alive on"}`
      : s.name;
  return (
    <RailTip label={tip}>
      <Link
        href={`/s/${s.id}`}
        aria-label={tip}
        aria-current={active ? "page" : undefined}
        style={{
          position: "relative",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          width: 44,
          height: 44,
          borderRadius: 12,
          cursor: "pointer",
          background: active ? "color-mix(in srgb, var(--primary) 12%, transparent)" : "transparent",
          transition: "background .2s",
        }}
        onMouseEnter={(e) => {
          if (!active) e.currentTarget.style.background = "color-mix(in srgb, var(--surface-container-high) 70%, transparent)";
        }}
        onMouseLeave={(e) => {
          if (!active) e.currentTarget.style.background = "transparent";
        }}
      >
        {active && <span style={{ position: "absolute", left: -6, top: 9, bottom: 9, width: 2.5, borderRadius: 9999, background: "var(--primary)" }} />}
        <ServiceLogo service={s} size={30} radius={8} />
        {/* Reachability — same pulsing StatusDot as System Status, in a small bezel so it reads
            against the logo. Bottom-right corner. */}
        <span
          style={{
            position: "absolute",
            bottom: -3,
            right: -3,
            width: 14,
            height: 14,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "var(--surface-lowest)",
            borderRadius: 9999,
          }}
        >
          <StatusDot status={s.status} size={8} />
        </span>
        {/* Keep-alive flag (top-right) — dim when merely flagged, filled + glowing when live. */}
        {s.embeddable && s.keepAlive && (
          <span
            style={{
              position: "absolute",
              top: -4,
              right: -4,
              width: 16,
              height: 16,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "var(--surface-lowest)",
              borderRadius: 9999,
            }}
          >
            <KeepAliveCell service={s} live={live} iconOnly />
          </span>
        )}
        {recent && (
          <span
            style={{
              position: "absolute",
              bottom: -2,
              left: -2,
              width: 15,
              height: 15,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "var(--surface-container-high)",
              color: "var(--on-surface-variant)",
              borderRadius: 9999,
              border: "2px solid var(--surface-lowest)",
            }}
          >
            <Icon name="history" size={9} />
          </span>
        )}
      </Link>
    </RailTip>
  );
}

export function Rail({ onApps }: { onApps: () => void }) {
  const pathname = usePathname();
  const { keptAliveIds } = usePortal();
  const { pinned, recent, hasRail } = useRailApps();
  if (!hasRail) return null;

  return (
    <nav aria-label="Pinned apps" className="aerie-rail">
      <div className="aerie-rail-pill">
        <div className="rail-scroll aerie-rail-apps">
          {pinned.map((s) => (
            <RailServiceNav key={s.id} s={s} active={pathname === `/s/${s.id}`} live={keptAliveIds.includes(s.id)} />
          ))}
          {recent && (
            <>
              <div className="aerie-rail-rule" />
              <RailServiceNav key={recent.id} s={recent} recent active={pathname === `/s/${recent.id}`} live={keptAliveIds.includes(recent.id)} />
            </>
          )}
        </div>
        <RailTip label="All apps">
          <button type="button" className="aerie-shell-btn" aria-label="All apps" onClick={onApps}>
            <Icon name="apps" size={22} />
          </button>
        </RailTip>
      </div>
    </nav>
  );
}
