"use client";
// The announcements inside the simple status. Plain text only: React escapes it, nothing becomes a link.
import React from "react";
import { Icon } from "@/components/primitives";

export function StatusNotices({ notices = [] }: { notices?: { id: number; text: string }[] }) {
  if (notices.length === 0) return null;
  return (
    <ul className="aerie-status-notices" aria-label="Announcements">
      {notices.map((n) => (
        <li key={n.id}>
          <span aria-hidden="true"><Icon name="campaign" size={18} /></span>
          <span>{n.text}</span>
        </li>
      ))}
    </ul>
  );
}
