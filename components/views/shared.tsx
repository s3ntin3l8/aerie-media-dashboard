"use client";
// ============================================================
// AERIE — shared cells, badges + StatTile
// ============================================================
import React from "react";
import { Icon, Eyebrow } from "@/components/primitives";
import type { TraefikRoute, Service } from "@/lib/types";
import { keepAliveDisplay } from "@/lib/embed/keepAliveDisplay";

function RouteChip({ children, color, title }: { children: React.ReactNode; color: string; title?: string }) {
  return (
    <span
      title={title}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 3,
        fontFamily: "var(--font-mono)",
        fontSize: 10,
        lineHeight: 1.4,
        padding: "1px 6px",
        borderRadius: 9999,
        color,
        border: `1px solid color-mix(in srgb, ${color} 35%, transparent)`,
        background: `color-mix(in srgb, ${color} 12%, transparent)`,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </span>
  );
}

/** Keep-alive indicator for an embeddable service. Two-state (see keepAliveDisplay): a dim outline
 *  `autorenew` glyph when merely flagged, a filled + glowing accent glyph when its embed is live
 *  right now. */
export function KeepAliveCell({ service, live }: { service: Service; live: boolean }) {
  const d = keepAliveDisplay(service, live);
  if (!d.show) return null;
  return (
    <RouteChip color={d.color} title={d.title}>
      <Icon name="autorenew" size={11} fill={d.live} /> {d.live ? "live" : "keep-alive"}
    </RouteChip>
  );
}

// The serving Traefik node (aggregator-only) is folded into the tooltip.
const nodeSuffixOf = (route: TraefikRoute) => (route.instance ? ` · node ${route.instance}` : "");

/** Route-problem chip shown only when the router/backend is unhealthy. A health
 *  signal in a service's details on System. */
export function RouteHealthBadge({ route }: { route?: TraefikRoute }) {
  if (!route) return null;
  const routeBad = route.serverStatus === "down" || (route.status !== "enabled" && route.status !== "unknown");
  if (!routeBad) return null;
  const color = route.serverStatus === "down" ? "var(--error)" : "var(--amber)";
  return (
    <RouteChip color={color} title={`router ${route.status}, backend ${route.serverStatus} — ${route.router}${nodeSuffixOf(route)}`}>
      <Icon name="error" size={11} /> route
    </RouteChip>
  );
}

export function StatTile({ label, value, color = "var(--on-surface)", icon }: { label: string; value: React.ReactNode; color?: string; icon?: string }) {
  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        gap: 4,
        padding: "12px 16px",
        borderRadius: 12,
        background: "var(--surface-container-lowest)",
        border: "1px solid var(--outline-variant)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <Eyebrow>{label}</Eyebrow>
        {icon && <Icon name={icon} size={14} color={color} />}
      </div>
      <div style={{ fontFamily: "var(--font-headline)", fontWeight: 800, fontSize: 24, color, lineHeight: 1, letterSpacing: "-0.02em" }}>{value}</div>
    </div>
  );
}
