"use client";
// ============================================================
// AERIE — the open app's name and tools
// On desktop they live in the top bar. ServiceView has no bar of its own,
// except where a phone shows a kept app: it needs a way back there.
// ============================================================
import React from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/primitives";
import { ServiceLogo } from "@/components/ServiceLogo";
import { usePortal } from "@/components/portal/PortalProvider";
import { reloadApp } from "@/components/portal/appReload";
import { canOpen } from "@/lib/nav";
import type { Service } from "@/lib/types";

export function AppTools({ s }: { s: Service }) {
  const { favorites, toggleFavorite } = usePortal();
  const pinned = favorites.includes(s.id);
  const pinLabel = `${pinned ? "Unpin" : "Pin"} ${s.name}`;
  return (
    <div className="aerie-app-tools">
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

/** For an app that is already open when the window narrows to phone size. */
export function PhoneAppHeader({ s }: { s: Service }) {
  const router = useRouter();
  const { levels } = usePortal();
  // The way back never leads to a page this person can't open.
  const back = canOpen("/status", levels) ? { href: "/status", label: "Services" } : { href: "/", label: "Discover" };
  return (
    <div className="aerie-app-phone-bar">
      <button type="button" className="aerie-shell-btn" aria-label={`Back to ${back.label}`} onClick={() => router.push(back.href)}>
        <Icon name="arrow_back" size={22} />
      </button>
      <AppTools s={s} />
    </div>
  );
}
