"use client";
// ============================================================
// AERIE — names a rail button, on hover and on keyboard focus
// Positioned against the window: the rail's list scrolls, which would clip it.
// The button carries its own accessible name, so this is hidden from readers.
// ============================================================
import React, { useState } from "react";

function keyboardFocus(el: Element): boolean {
  try {
    return el.matches(":focus-visible");
  } catch {
    return true;
  }
}

export function RailTooltip({ name, note, children }: { name: string; note?: string; children: React.ReactNode }) {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const show = (el: Element) => {
    const box = el.getBoundingClientRect();
    setAt({ left: box.right + 12, top: box.top + box.height / 2 });
  };
  const hide = () => setAt(null);
  return (
    <div
      className="aerie-rail-tipbox"
      onPointerEnter={(e) => e.pointerType === "mouse" && show(e.currentTarget)}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(e) => keyboardFocus(e.target) && show(e.currentTarget)}
      onBlur={hide}
      onKeyDown={(e) => (e.key === "Escape" || e.altKey) && hide()}
    >
      {children}
      {at && (
        <span className="aerie-rail-tip" aria-hidden="true" style={at}>
          <strong>{name}</strong>
          {note && <span>{note}</span>}
        </span>
      )}
    </div>
  );
}
