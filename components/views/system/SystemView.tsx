"use client";
// ============================================================
// AERIE — System: what needs attention, then services and server
// Needs `system` write. All of it comes from the snapshot, which the
// server has already cut down to what this person may read.
// ============================================================
import React from "react";
import Link from "next/link";
import { Icon } from "@/components/primitives";
import { SystemAnnouncements } from "@/components/announcements/SystemAnnouncements";
import { useSnapshot } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { useSystemProblems } from "@/components/hooks/useSystemProblems";
import { ProblemCards } from "@/components/views/system/ProblemCards";
import { ServicesSection } from "@/components/views/system/ServicesSection";
import { ServerGlance, ServerSection } from "@/components/views/system/ServerSection";
import { TraefikNodes } from "@/components/views/system/TraefikNodes";
import { atLeast, NO_LEVELS } from "@/lib/auth/sections";
import { isDown, isMonitored } from "@/lib/systemProblems";

export function SystemView() {
  const phone = useIsMobile();
  const { levels = NO_LEVELS } = usePortal();
  const people = useSnapshot((s) => new Set((s.nowPlaying ?? []).map((np) => np.portalUser ?? np.user)).size);
  const mbps = useSnapshot((s) => (s.bandwidth ? Math.round(s.bandwidth.totalMbps) : null));
  const { services, disks, all, problems, dismissed, summary } = useSystemProblems();

  const monitored = services.filter(isMonitored);
  const running = monitored.filter((s) => !isDown(s.beats)).length;
  const runningText = monitored.length > 0 ? `${running} of ${monitored.length} services running` : "No services are monitored";
  // Without `streams` read the snapshot only holds one's own stream: nothing to count.
  const watching = atLeast(levels, "streams", "read") ? people : null;
  const watchingText = watching === null ? null : watching === 0 ? "Nobody is watching" : `${watching} ${watching === 1 ? "person" : "people"} watching`;

  return (
    <div className="aerie-system custom-scrollbar" data-phone={phone || undefined}>
      <header className="aerie-system-head">
        <h1>{summary.headline}</h1>
        {!phone && (
          <p className="aerie-system-sub">
            {runningText}
            {watchingText && (
              <>
                , <Link href="/streams">{watchingText}</Link>
              </>
            )}
          </p>
        )}
        <SystemAnnouncements phone={phone} />
      </header>

      <ProblemCards problems={problems} dismissed={dismissed} services={services} phone={phone} />

      {phone ? (
        <>
          {watchingText && (
            <Link href="/streams" className="aerie-system-watching">
              <span aria-hidden="true"><Icon name="play_circle" size={20} color="var(--primary)" /></span>
              <strong>{watchingText}</strong>
              {mbps !== null && watching ? <span>{mbps} Mbps</span> : null}
            </Link>
          )}
          <ServerGlance disks={disks} />
          <details className="aerie-system-more">
            <summary>All server figures</summary>
            <ServerSection disks={disks} />
          </details>
          <ServicesSection services={services} problems={all} phone subline={runningText} />
        </>
      ) : (
        <div className="aerie-system-columns">
          <ServicesSection services={services} problems={all} phone={false} />
          <ServerSection disks={disks} />
        </div>
      )}
      <TraefikNodes />
    </div>
  );
}
