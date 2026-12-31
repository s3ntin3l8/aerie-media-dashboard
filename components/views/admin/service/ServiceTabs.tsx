"use client";
// The tabs under a service's header: arrow keys, Home and End move between them,
// and the open one is in the address.
import React from "react";
import { useTabList } from "@/components/hooks/useTabList";

export type ServiceTab = "maintenance" | "settings";

const TABS: { id: ServiceTab; label: string }[] = [
  { id: "maintenance", label: "Maintenance" },
  { id: "settings", label: "Settings" },
];

export const SERVICE_PANEL_ID = "service-panel";
export const serviceTabId = (id: ServiceTab) => `service-tab-${id}`;

export function ServiceTabList({ open, unsaved }: { open: ServiceTab; unsaved: boolean }) {
  const { ref, onKeyDown, show } = useTabList(TABS.map((t) => t.id), open);
  return (
    <div ref={ref} role="tablist" aria-label="Parts of this page" className="svc-tabs" onKeyDown={onKeyDown}>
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
