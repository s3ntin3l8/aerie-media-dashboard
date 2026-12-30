"use client";
// The tab row of "Free up space": arrow keys, Home and End move between
// tabs, and the open one is in the address.
import React, { useRef } from "react";
import { Icon } from "@/components/primitives";
import { atLeast, type Requirement, type SectionLevels } from "@/lib/auth/sections";

export interface SpaceTab {
  id: "optimize" | "unwatched" | "people";
  label: string;
  icon: string;
  /** Every one of these is needed, on top of the page's own `library` write. */
  requires?: readonly Requirement[];
  Component: React.ComponentType;
}

export const SPACE_PANEL_ID = "space-panel";
export const spaceTabId = (id: string) => `space-tab-${id}`;

export function openTabs(tabs: readonly SpaceTab[], levels: Readonly<SectionLevels>): SpaceTab[] {
  return tabs.filter((t) => (t.requires ?? []).every((n) => atLeast(levels, n.section, n.level)));
}

export function SpaceTabList({ tabs, open }: { tabs: readonly SpaceTab[]; open: string }) {
  const list = useRef<HTMLDivElement>(null);
  const show = (id: string) => {
    const query = new URLSearchParams(window.location.search);
    query.set("tab", id);
    window.history.replaceState(null, "", `${window.location.pathname}?${query}`);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const at = tabs.findIndex((t) => t.id === open);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = (to + tabs.length) % tabs.length;
    list.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
    show(tabs[next].id);
  };
  return (
    <div ref={list} role="tablist" aria-label="Ways to free up space" className="space-tabs" onKeyDown={onKeyDown}>
      {tabs.map((t) => (
        <button
          key={t.id}
          id={spaceTabId(t.id)}
          type="button"
          role="tab"
          aria-selected={t.id === open}
          aria-controls={t.id === open ? SPACE_PANEL_ID : undefined}
          tabIndex={t.id === open ? 0 : -1}
          data-offline-ok
          onClick={() => show(t.id)}
        >
          <span aria-hidden="true">
            <Icon name={t.icon} size={18} />
          </span>
          {t.label}
        </button>
      ))}
    </div>
  );
}
