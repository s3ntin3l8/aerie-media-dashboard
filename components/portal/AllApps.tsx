"use client";
// ============================================================
// AERIE — all apps: the desktop dialog (phones have AppsSheet)
// Lists the apps this person may see; each opens at /s/<id>.
// ============================================================
import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { tabToMessages } from "@/components/portal/MessageProvider";
import { useOverlay } from "@/components/hooks/useOverlay";
import { Icon } from "@/components/primitives";
import { ServiceLogo } from "@/components/ServiceLogo";
import { usePortal } from "@/components/portal/PortalProvider";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";
import { isPlainClick, switchedTo } from "@/components/portal/useOpenApp";

/** What makes the apps panel a modal dialog: focus moves in and stays in, Escape closes,
 *  focus returns to what opened it, and the panel is seen leaving (useOverlay). */
export function useDialogFocus(panelRef: React.RefObject<HTMLDivElement | null>, onClose: () => void) {
  const { setModalOpen } = usePortal();
  useOverlay(panelRef);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    setModalOpen(true);
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      // aria-modal promises the page behind is inert: keep Tab inside the panel.
      const stops = [...(panelRef.current?.querySelectorAll<HTMLElement>("a, button") ?? [])];
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (panelRef.current && tabToMessages(e, panelRef.current, stops)) return;
      const inside = panelRef.current?.contains(document.activeElement) && document.activeElement !== panelRef.current;
      if (!inside || (e.shiftKey && document.activeElement === first) || (!e.shiftKey && document.activeElement === last)) {
        e.preventDefault();
        (e.shiftKey ? last : first)?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      setModalOpen(false);
    };
  }, [setModalOpen, panelRef]);
}

export function AllApps({ onClose }: { onClose: () => void }) {
  const apps = useVisibleServices("launcher");
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(panelRef, onClose);

  return (
    <div className="aerie-apps-scrim" onClick={onClose}>
      <div ref={panelRef} role="dialog" aria-modal="true" aria-label="All apps" tabIndex={-1} className="aerie-apps-panel" onClick={(e) => e.stopPropagation()}>
        <div className="aerie-apps-head">
          <h2>All apps</h2>
          <button type="button" className="aerie-shell-btn" aria-label="Close" onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        </div>
        {apps.length === 0 ? (
          <p className="aerie-apps-empty">No apps to show yet.</p>
        ) : (
          <ul className="aerie-apps-grid">
            {apps.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/s/${s.id}`}
                  onClick={(e) => {
                    if (isPlainClick(e)) switchedTo(s.id);
                    onClose();
                  }}
                >
                  <ServiceLogo service={s} size={44} radius={12} />
                  <span>{s.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
