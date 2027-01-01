"use client";
// ============================================================
// AERIE — ⌘K search menu: when it is in the page
// ============================================================
import React, { useState } from "react";
import { SearchMenu } from "@/components/portal/SearchMenu";
import { usePortal } from "@/components/portal/PortalProvider";
import { usePresence } from "@/components/hooks/usePresence";

/** How long closing takes (styles/search-menu.css). */
export const SEARCH_LEAVE_MS = 140;

export function CommandPalette() {
  const { paletteOpen } = usePortal();
  const { mounted, leaving } = usePresence(paletteOpen, SEARCH_LEAVE_MS);
  // Each opening is a new menu, also one that comes while the last still leaves.
  const [opening, setOpening] = useState({ open: paletteOpen, n: 0 });
  if (opening.open !== paletteOpen) setOpening({ open: paletteOpen, n: opening.n + (paletteOpen ? 1 : 0) });
  return mounted ? <SearchMenu key={opening.n} leaving={leaving} /> : null;
}
