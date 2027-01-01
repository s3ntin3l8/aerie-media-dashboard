"use client";
// ============================================================
// AERIE — the app rail: pinned apps, the last opened one, all apps
// Sections live in the top bar. With nothing pinned there is no rail.
// Pinned apps are reordered by dragging or with Alt+Arrow up/down.
// ============================================================
import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/primitives";
import { ServiceLogo } from "@/components/ServiceLogo";
import { RailTooltip } from "@/components/portal/RailTooltip";
import { usePortal } from "@/components/portal/PortalProvider";
import { useRailApps } from "@/components/portal/useShellNav";
import { useReorder } from "@/components/portal/useReorder";
import { useReadyApps } from "@/components/portal/readyApps";
import { isPlainClick } from "@/components/portal/useOpenApp";
import { forgetOrigin } from "@/lib/embed/origin";
import type { Service } from "@/lib/types";

type LinkProps = Omit<React.ComponentProps<typeof Link>, "href">;

// One app: its logo, a dot when it is known to be down, and nothing when it works.
function RailApp({ s, active, recent = false, ready = false, ...link }: { s: Service; active: boolean; recent?: boolean; ready?: boolean } & LinkProps & { ref?: React.Ref<HTMLAnchorElement> }) {
  const down = s.status === "down";
  const label = [s.name, down && "not responding", recent && "recently opened"].filter(Boolean).join(", ");
  const note = down ? "Not responding" : ready ? "Ready, opens instantly" : recent ? "Recently opened" : undefined;
  return (
    <RailTooltip name={s.name} note={note}>
      <Link href={`/s/${s.id}`} className="aerie-rail-app" aria-label={label} aria-current={active ? "page" : undefined} draggable={false} onDragStart={(e) => e.preventDefault()} {...link} onClick={(e) => {
        link.onClick?.(e);
        // Switching apps: there is no page to go back to.
        if (isPlainClick(e)) forgetOrigin(s.id);
      }}>
        <ServiceLogo service={s} size={32} radius={9} />
        {down && <span className="aerie-rail-down" aria-hidden="true" />}
        {recent && (
          <span className="aerie-rail-recent" aria-hidden="true">
            <Icon name="history" size={9} />
          </span>
        )}
      </Link>
    </RailTooltip>
  );
}

export function Rail({ onApps }: { onApps: () => void }) {
  const pathname = usePathname();
  const { reorderFavorites } = usePortal();
  const readyIds = useReadyApps();
  const { pinned, recent, hasRail } = useRailApps();
  const [announcement, setAnnouncement] = useState("");
  const [failed, setFailed] = useState(false);

  const save = async (order: string[], moved: string) => {
    const name = pinned.find((s) => s.id === moved)?.name;
    setAnnouncement(`${name} moved to position ${order.indexOf(moved) + 1} of ${order.length}.`);
    setFailed(false);
    const saved = await reorderFavorites(order);
    if (!saved) {
      setAnnouncement("");
      setFailed(true);
    }
  };
  const { order, draggingId, setItem, onPointerDown, onKeyDown, onClick } = useReorder(
    pinned.map((s) => s.id),
    (next, moved) => void save(next, moved),
  );

  if (!hasRail) return null;
  const inOrder = order.map((id) => pinned.find((s) => s.id === id)).filter((s): s is Service => s != null);
  const state = (s: Service) => ({ s, active: pathname === `/s/${s.id}`, ready: readyIds.includes(s.id) });

  return (
    <nav aria-label="Pinned apps" className="aerie-rail">
      <div className="aerie-rail-pill">
        <div className="rail-scroll aerie-rail-apps">
          {inOrder.map((s) => (
            <RailApp
              key={s.id}
              {...state(s)}
              ref={(el) => setItem(s.id, el)}
              data-pinned=""
              data-dragging={draggingId === s.id || undefined}
              aria-describedby="aerie-rail-help"
              aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
              onPointerDown={(e) => onPointerDown(s.id, e)}
              onKeyDown={(e) => {
                onKeyDown(s.id, e);
                // Moving an element in the page can drop its focus.
                const el = e.currentTarget;
                if (e.altKey) requestAnimationFrame(() => el.focus());
              }}
              onClick={onClick}
            />
          ))}
          {recent && (
            <>
              <div className="aerie-rail-rule" />
              <RailApp key={recent.id} {...state(recent)} recent />
            </>
          )}
        </div>
        <RailTooltip name="All apps">
          <button type="button" className="aerie-shell-btn" aria-label="All apps" onClick={onApps}>
            <Icon name="apps" size={22} />
          </button>
        </RailTooltip>
      </div>
      <p id="aerie-rail-help" className="sr-only">
        Press Alt and the up or down arrow to move this app.
      </p>
      <p className="sr-only" role="status">
        {announcement}
      </p>
      {failed && (
        <div className="aerie-rail-error" role="alert">
          <span>Couldn’t save the new order. Your apps are back where they were.</span>
          <button type="button" className="aerie-shell-btn" aria-label="Dismiss" onClick={() => setFailed(false)}>
            <Icon name="close" size={18} />
          </button>
        </div>
      )}
      {/* Keeps the pointer events while dragging: an iframe under the pointer would swallow them. */}
      {draggingId && <div className="aerie-drag-overlay" data-testid="drag-overlay" />}
    </nav>
  );
}
