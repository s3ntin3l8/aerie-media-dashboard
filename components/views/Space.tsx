"use client";
// ============================================================
// AERIE — Free up space: the disk, and the ways to make room as
// tabs (components/space/tabs.ts). Needs `library` write. One tree
// for desktop and phone (styles/space.css).
// ============================================================
import React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Icon } from "@/components/primitives";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { usePortal } from "@/components/portal/PortalProvider";
import { DiskSummary } from "@/components/space/DiskSummary";
import { openTabs, SpaceTabList, SPACE_PANEL_ID, spaceTabId } from "@/components/space/SpaceTabs";
import { SPACE_TABS } from "@/components/space/tabs";
import { NO_LEVELS } from "@/lib/auth/sections";
import type { Disk } from "@/lib/systemProblems";

/** `forecast` is the line beside the bar that says when the disk is full (issue #443). */
export function Space({ disks, forecast }: { disks: Disk[]; forecast?: React.ReactNode }) {
  const phone = useIsMobile();
  const { levels = NO_LEVELS } = usePortal();
  const asked = useSearchParams()?.get("tab");
  const tabs = openTabs(SPACE_TABS, levels);
  // An unknown tab, or one this person may not open, shows the first.
  const open = tabs.find((t) => t.id === asked) ?? tabs[0];

  return (
    <div className="space custom-scrollbar" data-phone={phone || undefined}>
      {phone && (
        <Link href="/library" className="space-back">
          <span aria-hidden="true">
            <Icon name="chevron_left" size={22} />
          </span>
          Library
        </Link>
      )}
      <header className="space-head">
        <h1>Free up space</h1>
        <DiskSummary disks={disks} phone={phone} forecast={forecast} />
        {open && <SpaceTabList tabs={tabs} open={open.id} />}
      </header>
      {open && (
        <section id={SPACE_PANEL_ID} role="tabpanel" aria-labelledby={spaceTabId(open.id)} className="space-panel">
          <open.Component />
        </section>
      )}
    </div>
  );
}
