"use client";
// The menu of one download row. More entries go in `entries`.
import React, { useEffect, useRef, useState } from "react";
import { leavingProps, MENU_LEAVE_MS } from "@/components/hooks/useMenu";
import { usePresence } from "@/components/hooks/usePresence";
import { Icon } from "@/components/primitives";
import { BusyButton } from "@/components/BusyButton";

export interface MenuEntry {
  label: string;
  icon: string;
  onSelect: () => void;
  /** It changes something right away: off while Aerie is unreachable (lib/offline/guard.ts). */
  changes?: boolean;
}

export function RowMenu({ name, entries, disabled, busy }: { name: string; entries: MenuEntry[]; disabled?: boolean; /** an entry's action is running */ busy?: boolean }) {
  const [open, setOpen] = useState(false);
  const { mounted, leaving } = usePresence(open && !disabled, MENU_LEAVE_MS);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="aerie-dl-rowmenu" ref={box}>
      <BusyButton ref={button} aria-label={`Actions for ${name}`} aria-expanded={open} busy={busy} disabled={disabled} onClick={() => setOpen((o) => !o)}>
        <Icon name="more_vert" size={20} />
      </BusyButton>
      {mounted && (
        <ul {...leavingProps(leaving)}>
          {entries.map((entry) => (
            <li key={entry.label}>
              <button
                type="button"
                data-changes={entry.changes || undefined}
                onClick={() => {
                  setOpen(false);
                  // Focus returns here when a dialog opened by the entry closes.
                  button.current?.focus();
                  entry.onSelect();
                }}
              >
                <span aria-hidden="true"><Icon name={entry.icon} size={18} /></span>
                {entry.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
