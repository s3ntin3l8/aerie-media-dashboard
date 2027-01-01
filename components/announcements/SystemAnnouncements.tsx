"use client";
// ============================================================
// AERIE — System's header: "Tell everyone", and what is showing or
// still to come, to change or end
// ============================================================
import React, { useState } from "react";
import { endAnnouncement } from "@/app/(portal)/announcements/actions";
import { AnnouncementDialog } from "@/components/announcements/AnnouncementDialog";
import { useAnnouncements } from "@/components/announcements/useAnnouncements";
import { usePortal } from "@/components/portal/PortalProvider";
import { Icon } from "@/components/primitives";
import { formatWhen, type Announcement } from "@/lib/announcements";
import { atLeast, NO_LEVELS } from "@/lib/auth/sections";
import "@/styles/announcements.css";

export function when(a: Announcement): string {
  const parts = [
    a.maintenance ? "Planned maintenance" : "",
    a.current ? "" : `From ${formatWhen(a.startsAt)}`,
    a.endsAt ? `until ${formatWhen(a.endsAt)}` : "until removed",
  ].filter(Boolean);
  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function SystemAnnouncements({ phone }: { phone: boolean }) {
  const { levels = NO_LEVELS } = usePortal();
  return atLeast(levels, "system", "write") ? <Manage phone={phone} /> : null;
}

function Manage({ phone }: { phone: boolean }) {
  const { items, reload } = useAnnouncements();
  const [open, setOpen] = useState<{ existing?: Announcement } | null>(null);
  // Ending takes a second tap.
  const [ending, setEnding] = useState<number>();
  const [error, setError] = useState<string>();

  const end = async (id: number) => {
    setError(undefined);
    const result = await endAnnouncement(id).catch(() => ({ ok: false as const, message: "That didn't work. Try again." }));
    if (!result.ok) setError(result.message);
    setEnding(undefined);
    reload();
  };

  return (
    <>
      <button data-changes type="button" className="btn btn-secondary ann-tell" onClick={() => setOpen({})}>
        <span aria-hidden="true"><Icon name="campaign" size={20} /></span>
        Tell everyone
      </button>
      {items.length > 0 && (
        <ul className="ann-list" aria-label="Announcements">
          {items.map((a) => (
            <li key={a.id}>
              <div>
                <p>{a.text}</p>
                <small>{when(a)}</small>
              </div>
              <button data-changes type="button" className="btn btn-secondary" onClick={() => setOpen({ existing: a })}>Change</button>
              <button data-changes type="button" className="btn btn-secondary" onClick={() => (ending === a.id ? end(a.id) : setEnding(a.id))}>
                {ending === a.id ? "End it now" : "End"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="ann-error">{error}</p>}
      {open && <AnnouncementDialog existing={open.existing} phone={phone} onClose={() => setOpen(null)} onSaved={reload} />}
    </>
  );
}
