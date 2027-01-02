"use client";
// ============================================================
// AERIE — "4 watching" in the top bar, the way to Who's watching
// Needs `streams` read: without it the snapshot still holds one's own
// stream, which must not show up here. Nobody watching: no chip.
// ============================================================
import React from "react";
import Link from "next/link";
import { Icon } from "@/components/primitives";
import { useSnapshot } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { atLeast, NO_LEVELS } from "@/lib/auth/sections";

/** How many people are watching; 0 for someone who may not know. A number, so that the bar redraws
 *  only when it changes. */
export function useWatchingCount(): number {
  const { levels = NO_LEVELS } = usePortal();
  const people = useSnapshot((s) => new Set((s.nowPlaying ?? []).map((np) => np.portalUser ?? np.user)).size);
  return atLeast(levels, "streams", "read") ? people : 0;
}

/** On a phone, and in a narrower window (styles/shell.css), the word is left to screen readers. */
export function WatchingChip({ phone = false }: { phone?: boolean }) {
  const people = useWatchingCount();
  if (people === 0) return null;
  return (
    <Link href="/streams" className="aerie-status-chip aerie-watching-chip" title="Who's watching">
      <span className="aerie-status-glyph" aria-hidden="true">
        <Icon name="play_circle" size={18} />
      </span>
      <span>
        {people}
        <span className={phone ? "sr-only" : "aerie-watching-word"}> watching</span>
      </span>
    </Link>
  );
}
