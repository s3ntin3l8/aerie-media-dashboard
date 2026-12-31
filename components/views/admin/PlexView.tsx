"use client";
import React from "react";
import { useFlash } from "@/components/hooks/useFlash";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { Toast } from "@/components/modals/Toast";
import { AdminFrame } from "@/components/views/admin/AdminFrame";
import { AdminHeading } from "@/components/views/admin/AdminHeading";
import { AdminParts } from "@/components/views/admin/AdminParts";
import { AdminPlex } from "@/components/views/admin/AdminPlex";

export function PlexView() {
  const isMobile = useIsMobile();
  const [toast, flash] = useFlash();
  return (
    <AdminFrame>
      <AdminParts current="plex" />
      <AdminHeading title="Looking after Plex" sub="Scan libraries and run Plex’s maintenance tasks." />
      <AdminPlex isMobile={isMobile} flash={flash} />
      <Toast message={toast} />
    </AdminFrame>
  );
}
