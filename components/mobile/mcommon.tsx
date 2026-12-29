"use client";
// Shared display helpers reused across mobile screens.
// Ported from the design's mobile/mcommon.jsx, adapted to live data.
import React from "react";
import { Icon } from "@/components/primitives";

// ── SectionHead ────────────────────────────────────────────
export function SectionHead({
  icon, title, count, color = "var(--primary)", live, onAction, actionLabel = "see all",
}: {
  icon?: string; title: string; count?: string; color?: string;
  live?: boolean; onAction?: () => void; actionLabel?: string;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
      {icon && <Icon name={icon} size={16} color={color} />}
      <span style={{ fontFamily: "var(--font-body)", fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--on-surface)" }}>
        {title}
      </span>
      {live && (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--originator-own)" }} />
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--originator-own)", fontWeight: 600 }}>LIVE</span>
        </span>
      )}
      {count != null && <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--on-surface-variant)" }}>{count}</span>}
      <span style={{ flex: 1 }} />
      {onAction && (
        <button onClick={onAction} style={{ display: "inline-flex", alignItems: "center", gap: 3, background: "none", border: "none", cursor: "pointer", padding: "4px 2px", color: "var(--primary)", fontFamily: "var(--font-body)", fontSize: 11, fontWeight: 700 }}>
          {actionLabel}<Icon name="arrow_right_alt" size={14} />
        </button>
      )}
    </div>
  );
}
