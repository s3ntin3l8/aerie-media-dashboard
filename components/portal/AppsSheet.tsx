"use client";
// ============================================================
// AERIE — the phone's apps sheet
// The last app on top, the pinned ones, then all of them. With an app
// open it also pins it, opens it in a new tab and leads back to Aerie.
// ============================================================
import React, { useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/primitives";
import { ServiceLogo } from "@/components/ServiceLogo";
import { usePortal } from "@/components/portal/PortalProvider";
import { useDialogFocus } from "@/components/portal/AllApps";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";
import { serviceIdFromPath } from "@/lib/embed/keepAlive";
import { switchedTo } from "@/components/portal/useOpenApp";
import type { Service } from "@/lib/types";

export function AppsSheet({ onClose, onOpen, onLeave }: { onClose: () => void; onOpen: (id: string) => void; onLeave: () => void }) {
  const { favorites, toggleFavorite, lastOpened, keptAliveIds } = usePortal();
  const visible = useVisibleServices("bare");
  const launchable = useVisibleServices("launcher");
  const currentId = serviceIdFromPath(usePathname());
  const panelRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  useDialogFocus(panelRef, onClose);

  const find = (id: string | null | undefined) => visible.find((s) => s.id === id);
  const current = find(currentId);
  // "Open" is only said of an app whose frame is really still there.
  const held = find(keptAliveIds[0]);
  const top = current && !current.embeddable ? current : (held ?? find(lastOpened));
  const pinned = favorites.map(find).filter((s): s is Service => s != null);
  const all = expanded || pinned.length === 0;
  const grid = (all ? launchable : pinned).filter((s) => s.id !== top?.id);

  const link = (s: Service) => ({
    href: `/s/${s.id}`,
    onClick: (e: React.MouseEvent) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      switchedTo(s.id);
      onOpen(s.id);
    },
  });
  const logo = (s: Service) => (
    <span className="aerie-sheet-logo" data-down={s.status === "down" || undefined} aria-hidden="true">
      <ServiceLogo service={s} size={44} radius={12} />
    </span>
  );
  // Only a known outage is said; an unknown state says nothing.
  const down = (s: Service) =>
    s.status === "down" && <span className="aerie-sheet-note" data-down="">Not responding</span>;
  const pinLabel = top && `${favorites.includes(top.id) ? "Unpin" : "Pin"} ${top.name}`;

  return (
    <div className="aerie-apps-scrim" onClick={onClose}>
      <div ref={panelRef} role="dialog" aria-modal="true" aria-label="Apps" tabIndex={-1} className="aerie-apps-panel" onClick={(e) => e.stopPropagation()}>
        <div className="aerie-apps-head">
          <h2>Apps</h2>
          <button type="button" className="aerie-shell-btn" aria-label="Close" onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        </div>
        <div className="aerie-sheet-body">
          {top && (
            <div className="aerie-sheet-current">
              <Link {...link(top)}>
                {logo(top)}
                <span>
                  <strong>{top.name}</strong>
                  <small>{!top.embeddable ? "Opens in a new tab" : top.id === held?.id ? "Open, as you left it" : "Recently opened"}</small>
                  {down(top)}
                </span>
              </Link>
              {top.id === currentId && (
                <>
                  <button type="button" className="aerie-shell-btn aerie-app-pin" aria-label={pinLabel} data-pinned={favorites.includes(top.id) || undefined} onClick={() => toggleFavorite(top.id)}>
                    <Icon name="push_pin" size={20} fill={favorites.includes(top.id)} />
                  </button>
                  <a className="aerie-shell-btn" href={`${top.scheme}://${top.host}`} target="_blank" rel="noreferrer" aria-label={`Open ${top.name} in a new tab`}>
                    <Icon name="open_in_new" size={20} />
                  </a>
                </>
              )}
            </div>
          )}
          {grid.length > 0 ? (
            <ul className="aerie-sheet-grid" aria-label={all ? "All apps" : "Pinned apps"}>
              {grid.map((s) => (
                <li key={s.id}>
                  <Link {...link(s)}>
                    {logo(s)}
                    <span>{s.name}</span>
                    {!s.embeddable && <span className="aerie-sheet-note">New tab</span>}
                    {down(s)}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            !top && <p className="aerie-apps-empty">No apps to show yet.</p>
          )}
          {!all && (
            <button type="button" className="btn btn-secondary btn-wide" data-offline-ok onClick={() => setExpanded(true)}>
              <span aria-hidden="true"><Icon name="apps" size={18} /></span> All apps
            </button>
          )}
          {currentId && (
            <button type="button" className="btn btn-secondary btn-wide" data-offline-ok onClick={onLeave}>
              <span aria-hidden="true"><Icon name="arrow_back" size={18} /></span> Back to Aerie
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
