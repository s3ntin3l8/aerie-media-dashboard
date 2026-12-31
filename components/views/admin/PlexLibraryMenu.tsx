"use client";
// The other actions of a library on a phone, behind one button. Arrow keys walk the items,
// Escape and a click elsewhere close it.
import React from "react";
import { useMenu } from "@/components/hooks/useMenu";
import { Icon } from "@/components/primitives";

export interface MenuAction {
  label: string;
  run: () => void;
}

export function PlexLibraryMenu({ library, actions, disabled }: { library: string; actions: MenuAction[]; disabled: boolean }) {
  const { open, toggle, close, wrapRef, triggerRef, onMenuKey, onBlur } = useMenu();

  return (
    <div ref={wrapRef} className="plex-menu" onBlur={onBlur}>
      <button
        ref={triggerRef}
        type="button"
        className="btn btn-secondary plex-menu-button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More for ${library}`}
        data-offline-ok
        onClick={toggle}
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
                triggerRef.current?.focus();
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
