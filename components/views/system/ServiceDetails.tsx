"use client";
// ============================================================
// AERIE — one service's details: address, certificate, sign-in,
// uptime and version, and the way into the app
// ============================================================
import React from "react";
import { AppLink } from "@/components/portal/AppLink";
import { Icon } from "@/components/primitives";
import { ServiceLogo } from "@/components/ServiceLogo";
import { usePortal } from "@/components/portal/PortalProvider";
import { KeepAliveCell, RouteHealthBadge } from "@/components/views/shared";
import { embedAuthSummary } from "@/components/views/embedAuth";
import { CAT } from "@/lib/categories";
import { isDown, isMonitored } from "@/lib/systemProblems";
import type { Service } from "@/lib/types";

export function ServiceDetails({ s }: { s: Service }) {
  const { user, oidc, favorites, toggleFavorite, keptAliveIds } = usePortal();
  const { lockTitle, lockColor, authText, authTitle, authIcon, authColor } = embedAuthSummary(s, user.name || user.email || "session", oidc);
  const monitored = isMonitored(s);
  const pinned = favorites.includes(s.id);
  const facts: [string, React.ReactNode][] = [
    ["Address", <a key="a" href={`${s.scheme}://${s.host}`} target="_blank" rel="noreferrer">{s.host}</a>],
    ["Certificate", (
      <span key="c">
        <Icon name={s.scheme === "https" ? "lock" : "lock_open"} size={14} color={lockColor} /> {lockTitle}
      </span>
    )],
    ["Sign-in", (
      <span key="s">
        <Icon name={authIcon} size={14} color={authColor} /> {authText}
        <span className="aerie-system-more-text">{authTitle}</span>
      </span>
    )],
    ["Uptime", monitored ? `${s.uptime.toFixed(2)}% over 30 days` : "Not monitored"],
    ["Response", monitored && !isDown(s.beats) ? `${s.ms} ms` : "–"],
    ["Version", s.version ? `v${s.version.replace(/^v/i, "")}` : "–"],
    ["Kind", CAT[s.cat].label],
  ];

  return (
    <div className="aerie-system-details">
      <div className="aerie-system-details-top">
        <ServiceLogo service={s} size={36} radius={10} />
        {s.note && <span>{s.note}</span>}
        <RouteHealthBadge route={s.route} />
        <KeepAliveCell service={s} live={keptAliveIds.includes(s.id)} />
      </div>
      <dl>
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="aerie-problem-actions">
        <AppLink app={s.id} className="aerie-system-btn aerie-system-btn--main">
          {s.embeddable ? "Open here" : "Open"}
        </AppLink>
        <button data-changes type="button" className="aerie-system-btn" onClick={() => toggleFavorite(s.id)}>
          {pinned ? "Unpin" : "Pin"}
        </button>
      </div>
    </div>
  );
}
