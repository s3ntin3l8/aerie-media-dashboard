"use client";
// The behaviour of a menu that opens from a button: the first item gets the focus,
// arrow keys walk the items, Escape (back to the button), a click elsewhere and
// tabbing out close it, and the portal shortcuts are off while it is open.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePortal } from "@/components/portal/PortalProvider";

/** `menuitem`, `menuitemcheckbox` and `menuitemradio`. */
const ITEMS = '[role^="menuitem"]';

export function useMenu() {
  const { setModalOpen } = usePortal();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const toggle = useCallback(() => setOpen((v) => !v), []);
  const close = useCallback(() => setOpen(false), []);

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
      triggerRef.current?.focus();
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

  return { open, toggle, close, wrapRef, triggerRef, onMenuKey, onBlur };
}
