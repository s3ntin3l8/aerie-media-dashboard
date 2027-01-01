"use client";
// ============================================================
// AERIE — "3 dismissed" under the cards, and the list behind it
// ============================================================
import React, { useId, useState } from "react";
import { Icon } from "@/components/primitives";
import { Unfold } from "@/components/Unfold";
import { dayOf, formatDay } from "@/lib/days";
import type { Dismissal } from "@/lib/dismissals";
import { DISK_CRITICAL_PCT } from "@/lib/systemProblems";

/** When it was dismissed, and what brings it back by itself. */
export function dismissalNote({ key, tone, at }: Dismissal): string {
  const day = dayOf(at);
  const on = day === null ? "Dismissed" : `Dismissed on ${formatDay(day, { day: "numeric", month: "long" })}`;
  return key.startsWith("disk:") && tone === "warn" ? `${on}. Comes back at ${DISK_CRITICAL_PCT}%.` : on;
}

export function DismissedProblems({ dismissed, toggleRef, onRestore }: {
  dismissed: Dismissal[];
  toggleRef: React.Ref<HTMLButtonElement>;
  onRestore: (d: Dismissal) => void;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (dismissed.length === 0) return null;
  return (
    <section className="aerie-dismissed">
      <button
        ref={toggleRef}
        type="button"
        className="btn btn-ghost btn-xs"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true"><Icon name={open ? "expand_less" : "expand_more"} size={20} /></span>
        {dismissed.length} dismissed
      </button>
      {open && (
        <Unfold>
          <ul id={listId}>
            {dismissed.map((d) => (
              <li key={d.key}>
                <div>
                  <strong>{d.title}</strong>
                  <span>{dismissalNote(d)}</span>
                </div>
                <button type="button" className="btn btn-secondary" aria-label={`Show again: ${d.title}`} onClick={() => onRestore(d)}>
                  Show again
                </button>
              </li>
            ))}
          </ul>
        </Unfold>
      )}
    </section>
  );
}
