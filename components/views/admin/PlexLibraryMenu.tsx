"use client";
// The other actions of a library on a phone, behind one button. Arrow keys walk the items,
// Escape and a click elsewhere close it.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/primitives";
import { usePortal } from "@/components/portal/PortalProvider";

export interface MenuAction {
  label: string;
  run: () => void;
}

export function PlexLibraryMenu({ library, actions, disabled }: { library: string; actions: MenuAction[]; disabled: boolean }) {
  const { setModalOpen } = usePortal();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    setModalOpen(true);
    wrap.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
      trigger.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      setModalOpen(false);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close, setModalOpen]);

  const onMenuKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...(wrap.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  };

  return (
    <div
      ref={wrap}
      className="plex-menu"
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) close();
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="btn btn-secondary plex-menu-button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More for ${library}`}
        data-offline-ok
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="expand_more" size={20} />
      </button>
      {open && (
        <div role="menu" aria-label={library} className="aerie-menu" onKeyDown={onMenuKey}>
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              role="menuitem"
              className="aerie-menu-item"
              data-changes
              disabled={disabled}
              onClick={() => {
                close();
                trigger.current?.focus();
                a.run();
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
