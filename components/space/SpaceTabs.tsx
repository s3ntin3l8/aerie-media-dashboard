"use client";
// The tab row of "Free up space": arrow keys, Home and End move between
// tabs, and the open one is in the address.
import React from "react";
import { useTabList } from "@/components/hooks/useTabList";
import { Icon } from "@/components/primitives";
import { SlideMark } from "@/components/portal/SlideMark";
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
  const { ref, onKeyDown, show } = useTabList(tabs.map((t) => t.id), open);
  return (
    <div ref={ref} role="tablist" aria-label="Ways to free up space" className="space-tabs" onKeyDown={onKeyDown}>
      <SlideMark />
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
