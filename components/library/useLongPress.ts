"use client";
// ============================================================
// AERIE — a long press on a title starts "Select" on a phone
// Moving the finger or a scroll cancels it. The tap that ends a
// long press neither opens the title nor unselects it again, and
// the browser's own menu stays away.
// ============================================================
import React, { useEffect, useRef } from "react";

export const LONG_PRESS_MS = 500;
const SLACK_PX = 10;

export function useLongPress(enabled: boolean, onLongPress: (key: string) => void) {
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cancel = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };
  useEffect(() => cancel, []);

  if (!enabled) return {};
  return {
    onPointerDown: (e: React.PointerEvent) => {
      cancel();
      fired.current = false;
      const key = (e.target as HTMLElement).closest<HTMLElement>("[data-entry]")?.dataset.entry;
      if (!key || e.pointerType === "mouse") return;
      const timer = setTimeout(() => {
        press.current = null;
        fired.current = true;
        onLongPress(key);
      }, LONG_PRESS_MS);
      press.current = { timer, x: e.clientX, y: e.clientY };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const at = press.current;
      if (at && Math.hypot(e.clientX - at.x, e.clientY - at.y) > SLACK_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onKeyDown: () => {
      fired.current = false;
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (!fired.current) return;
      fired.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
    onContextMenu: (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest("[data-entry]")) e.preventDefault();
    },
  };
}
