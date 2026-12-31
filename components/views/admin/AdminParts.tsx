"use client";
// The row of links between the parts of Admin.
import React from "react";
import Link from "next/link";
import { useData } from "@/components/portal/DataProvider";

export type AdminPart = "services" | "people" | "permissions" | "activity" | "visibility" | "plex";

const PARTS: { id: AdminPart; href: string; label: string }[] = [
  { id: "services", href: "/admin", label: "Services" },
  { id: "people", href: "/admin/people", label: "People" },
  { id: "permissions", href: "/admin/permissions", label: "Permissions" },
  { id: "activity", href: "/admin/activity", label: "Activity" },
  { id: "visibility", href: "/admin/visibility", label: "Visibility" },
  { id: "plex", href: "/admin/plex", label: "Plex" },
];

export function AdminParts({ current }: { current: AdminPart }) {
  const { allServices } = useData();
  // Plex maintenance needs a stored token.
  const plex = allServices.some((s) => s.id === "plex" && s.hasSecret);
  return (
    <nav className="aerie-admin-parts" aria-label="Admin">
      {PARTS.filter((p) => p.id !== "plex" || plex).map((p) => (
        <Link key={p.id} href={p.href} aria-current={p.id === current ? "page" : undefined}>
          {p.label}
        </Link>
      ))}
    </nav>
  );
}
