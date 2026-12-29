"use client";
// ============================================================
// AERIE — current announcements at the top of Discover
// Plain text only: React escapes it, nothing becomes a link.
// ============================================================
import React, { useState } from "react";
import { hideAnnouncement } from "@/app/(portal)/announcements/actions";
import { useAnnouncements } from "@/components/announcements/useAnnouncements";
import { Icon } from "@/components/primitives";
import "@/styles/announcements.css";

export function AnnouncementBanner() {
  const { items } = useAnnouncements();
  const [gone, setGone] = useState<number[]>([]);
  const [error, setError] = useState<string>();
  const shown = items.filter((a) => a.current && !a.hidden && !gone.includes(a.id));

  const hide = async (id: number) => {
    setError(undefined);
    setGone((ids) => [...ids, id]);
    const result = await hideAnnouncement(id).catch(() => ({ ok: false as const, message: "That didn't work. Try again." }));
    if (result.ok) return;
    setGone((ids) => ids.filter((old) => old !== id));
    setError(result.message);
  };

  if (shown.length === 0 && !error) return null;
  return (
    <div className="ann-banner">
      {shown.length > 0 && (
        <ul aria-label="Announcements">
          {shown.map((a) => (
            <li key={a.id}>
              <span aria-hidden="true"><Icon name="campaign" size={20} /></span>
              <p>{a.text}</p>
              <button data-changes type="button" aria-label="Hide announcement" onClick={() => hide(a.id)}>
                <span aria-hidden="true"><Icon name="close" size={18} /></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="ann-error">{error}</p>}
    </div>
  );
}
