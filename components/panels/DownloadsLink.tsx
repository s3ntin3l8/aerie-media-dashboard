"use client";
// The way from the dashboard's queue panel to the whole queue, for who may read it.
import React from "react";
import Link from "next/link";
import { usePortal } from "@/components/portal/PortalProvider";
import { canOpen } from "@/lib/nav";
import { NO_LEVELS } from "@/lib/auth/sections";

export function DownloadsLink() {
  const { levels = NO_LEVELS } = usePortal();
  if (!canOpen("/downloads", levels)) return null;
  return (
    <Link href="/downloads" aria-label="Open Downloads" style={{ display: "inline-flex", alignItems: "center", justifyContent: "flex-end", minHeight: 44, minWidth: 44, margin: "-12px 0", color: "var(--primary)", fontSize: 12, fontWeight: 700 }}>
      See all
    </Link>
  );
}
