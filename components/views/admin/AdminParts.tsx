"use client";
// The row of links between the parts of Admin.
import React from "react";
import Link from "next/link";

export type AdminPart = "services" | "people" | "permissions" | "activity";

const PARTS: { id: AdminPart; href: string; label: string }[] = [
  { id: "services", href: "/admin", label: "Services" },
  { id: "people", href: "/admin/people", label: "People" },
  { id: "permissions", href: "/admin/permissions", label: "Permissions" },
  { id: "activity", href: "/admin/activity", label: "Activity" },
];

export function AdminParts({ current }: { current: AdminPart }) {
  return (
    <nav className="aerie-admin-parts" aria-label="Admin">
      {PARTS.map((p) => (
        <Link key={p.id} href={p.href} aria-current={p.id === current ? "page" : undefined}>
          {p.label}
        </Link>
      ))}
    </nav>
  );
}
