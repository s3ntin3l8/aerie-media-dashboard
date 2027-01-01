"use client";
// ============================================================
// AERIE — the way from the simple status to Who's watching, for people
// with `streams` read but no `system` write (who have it on System).
// It says how many people, nothing more.
// ============================================================
import React from "react";
import Link from "next/link";
import { Icon } from "@/components/primitives";
import { useSnapshot } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { atLeast, NO_LEVELS } from "@/lib/auth/sections";

export function WatchingLink({ onNavigate }: { onNavigate?: () => void }) {
  const { levels = NO_LEVELS } = usePortal();
  const people = useSnapshot((s) => new Set((s.nowPlaying ?? []).map((np) => np.portalUser ?? np.user)).size);
  if (!atLeast(levels, "streams", "read") || atLeast(levels, "system", "write")) return null;
  return (
    <Link href="/streams" className="aerie-status-watching" onClick={onNavigate}>
      <span aria-hidden="true"><Icon name="play_circle" size={20} /></span>
      {people === 0 ? "Nobody is watching" : `${people} ${people === 1 ? "person" : "people"} watching`}
    </Link>
  );
}
