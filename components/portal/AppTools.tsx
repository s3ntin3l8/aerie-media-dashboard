"use client";
// ============================================================
// AERIE — the open app's name and tools
// Desktop only: they live in the top bar. A phone has its own slim bar
// (MobileAppBar) and the apps sheet.
// ============================================================
import React from "react";
import { Icon } from "@/components/primitives";
import { ServiceLogo } from "@/components/ServiceLogo";
import { AppBack } from "@/components/portal/AppBack";
import { usePortal } from "@/components/portal/PortalProvider";
import { reloadApp } from "@/components/portal/appReload";
import type { Service } from "@/lib/types";

export function AppTools({ s }: { s: Service }) {
  const { favorites, toggleFavorite } = usePortal();
  const pinned = favorites.includes(s.id);
  const pinLabel = `${pinned ? "Unpin" : "Pin"} ${s.name}`;
  return (
    <div className="aerie-app-tools">
      <AppBack appId={s.id} />
      <ServiceLogo service={s} size={32} radius={9} />
      <h1>{s.name}</h1>
      {s.embeddable && (
        <button type="button" className="aerie-shell-btn" aria-label={`Reload ${s.name}`} title="Reload" onClick={() => reloadApp(s.id)}>
          <Icon name="refresh" size={20} />
        </button>
      )}
      <a className="aerie-shell-btn" href={`${s.scheme}://${s.host}`} target="_blank" rel="noreferrer" aria-label={`Open ${s.name} in a new tab`} title="Open in a new tab">
        <Icon name="open_in_new" size={20} />
      </a>
      <button type="button" className="aerie-shell-btn aerie-app-pin" aria-label={pinLabel} title={pinLabel} data-pinned={pinned || undefined} onClick={() => toggleFavorite(s.id)}>
        <Icon name="push_pin" size={20} fill={pinned} />
      </button>
    </div>
  );
}
