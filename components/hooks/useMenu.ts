"use client";
// The behaviour of a menu that opens from a button: the first item gets the focus,
// arrow keys walk the items, Escape (back to the button), a click elsewhere and
// tabbing out close it, and the portal shortcuts are off while it is open.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePresence } from "@/components/hooks/usePresence";
import { usePortal } from "@/components/portal/PortalProvider";

/** `menuitem`, `menuitemcheckbox` and `menuitemradio`. */
const ITEMS = '[role^="menuitem"]';

/** How long a menu takes to leave (styles/overlays.css). */
export const MENU_LEAVE_MS = 100;

/** For the menu itself while it leaves: it takes no clicks and is not read out. */
export const leavingProps = (leaving: boolean) =>
  leaving ? ({ "data-leaving": "", inert: true, "aria-hidden": true } as const) : {};

export function useMenu() {
  const { setModalOpen } = usePortal();
  const [open, setOpen] = useState(false);
  const { mounted, leaving } = usePresence(open, MENU_LEAVE_MS);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const toggle = useCallback(() => setOpen((v) => !v), []);
  const close = useCallback(() => {
    setOpen(false);
    // The focus leaves the menu before the menu does.
    const active = document.activeElement;
    if (active !== triggerRef.current && wrapRef.current?.contains(active)) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    setModalOpen(true);
    wrapRef.current?.querySelector<HTMLElement>(ITEMS)?.focus();
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      setModalOpen(false);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close, setModalOpen]);

  /** For the `role="menu"` element. */
  const onMenuKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...(wrapRef.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  };

  /** For the element around the button and the menu. Tabbing out closes the menu,
   *  so shortcuts don't stay off behind it. */
  const onBlur = (e: React.FocusEvent) => {
    if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) close();
  };

  /** The menu is in the page while `mounted`, and takes `menuProps`. */
  return { open, mounted, menuProps: leavingProps(leaving), toggle, close, wrapRef, triggerRef, onMenuKey, onBlur };
}
