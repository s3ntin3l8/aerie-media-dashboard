"use client";
// ============================================================
// AERIE — the address of a read, as the page is being looked at
// While an admin previews as a member, a read asks the server for a
// member's answer (lib/auth/previewViewer.ts). Never for changes.
// ============================================================
import { useCallback } from "react";
import { usePortal } from "@/components/portal/PortalProvider";

export function useViewerUrl(): (url: string) => string {
  const { realRole, role } = usePortal();
  const previewing = realRole === "admin" && role !== "admin";
  return useCallback((url: string) => (previewing ? `${url}${url.includes("?") ? "&" : "?"}as=friend` : url), [previewing]);
}
