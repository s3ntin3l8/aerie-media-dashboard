// ============================================================
// AERIE — the placeholder of a list with nothing in it
// ============================================================
import React from "react";
import { Icon } from "@/components/primitives";

// `art` opts a list widget that is *idle-empty* (no data yet, but normally shows rows) into a
// richer, card-filling placeholder: vertically centred, with the icon set in a tinted badge so a
// short empty state doesn't read as a bare sliver in a tall desktop tile. "Needs setup / not
// connected" empties keep the plain (art-less) variant so the two stay visually distinct. The
// badge is built from CSS tokens, so it inverts correctly in dark mode for free.
export function Empty({ icon, line, sub, art }: { icon: string; line: string; sub?: string; art?: boolean }) {
  if (art) {
    return (
      <div style={{ display: "flex", flex: 1, height: "100%", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, padding: "24px 16px", textAlign: "center" }}>
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: "var(--radius-full)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "color-mix(in srgb, var(--surface-container-high) 70%, transparent)",
            boxShadow: "inset 0 0 0 1px var(--outline-variant)",
          }}
        >
          <Icon name={icon} size={30} color="color-mix(in srgb, var(--on-surface-variant) 65%, transparent)" />
        </div>
        <div style={{ fontWeight: 600, fontSize: 13, color: "var(--on-surface)" }}>{line}</div>
        {sub && <div style={{ fontSize: 11.5, color: "var(--on-surface-variant)", maxWidth: 220 }}>{sub}</div>}
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6, padding: "32px 16px", textAlign: "center" }}>
      <Icon name={icon} size={28} color="color-mix(in srgb, var(--on-surface-variant) 55%, transparent)" />
      <div style={{ fontWeight: 600, fontSize: 13, color: "var(--on-surface)" }}>{line}</div>
      {sub && <div style={{ fontSize: 11.5, color: "var(--on-surface-variant)", maxWidth: 220 }}>{sub}</div>}
    </div>
  );
}
