"use client";
// The tabs under a service's header: arrow keys, Home and End move between them,
// and the open one is in the address.
import React, { useRef } from "react";

export type ServiceTab = "maintenance" | "settings";

const TABS: { id: ServiceTab; label: string }[] = [
  { id: "maintenance", label: "Maintenance" },
  { id: "settings", label: "Settings" },
];

export const SERVICE_PANEL_ID = "service-panel";
export const serviceTabId = (id: ServiceTab) => `service-tab-${id}`;

function show(id: ServiceTab) {
  const query = new URLSearchParams(window.location.search);
  query.set("tab", id);
  // Next only tells useSearchParams about a state without its own marks. The unsaved
  // guard's mark has to stay, or Back would no longer be caught.
  const state = window.history.state?.aerieUnsaved ? { aerieUnsaved: true } : null;
  window.history.replaceState(state, "", `${window.location.pathname}?${query}`);
}

export function ServiceTabList({ open, unsaved }: { open: ServiceTab; unsaved: boolean }) {
  const list = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const at = TABS.findIndex((t) => t.id === open);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = (to + TABS.length) % TABS.length;
    list.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
    show(TABS[next].id);
  };
  return (
    <div ref={list} role="tablist" aria-label="Parts of this page" className="svc-tabs" onKeyDown={onKeyDown}>
      {TABS.map((t) => (
        <button
          key={t.id}
          id={serviceTabId(t.id)}
          type="button"
          role="tab"
          aria-selected={t.id === open}
          aria-controls={t.id === open ? SERVICE_PANEL_ID : undefined}
          tabIndex={t.id === open ? 0 : -1}
          data-offline-ok
          onClick={() => show(t.id)}
        >
          {t.label}
          {t.id === "settings" && unsaved && open !== "settings" && <span className="svc-tab-note"> · unsaved</span>}
        </button>
      ))}
    </div>
  );
}
