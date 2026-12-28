"use client";
// ============================================================
// AERIE — the person's own access, as the snapshot poll reports it
// DataProvider hands each poll's role and levels up through this
// context; PortalProvider keeps them, so a changed level shows
// without a reload.
// ============================================================
import { createContext, useContext } from "react";
import { SECTIONS } from "@/lib/auth/sections";
import type { AppUser } from "@/lib/types";

/** What /api/snapshot sends about the person asking. Display only, like everything in the browser. */
export type ViewerAccess = Pick<AppUser, "role" | "levels">;

export const ViewerAccessCtx = createContext<(access: ViewerAccess) => void>(() => {});

export function useReportAccess(): (access: ViewerAccess) => void {
  return useContext(ViewerAccessCtx);
}

export function sameAccess(a: ViewerAccess, b: ViewerAccess): boolean {
  return a.role === b.role && SECTIONS.every((s) => a.levels[s] === b.levels[s]);
}
