"use client";
// ============================================================
// AERIE — System: what needs attention, then services and server
// Needs `system` write. All of it comes from the snapshot, which the
// server has already cut down to what this person may read.
// ============================================================
import React from "react";
import { SystemAnnouncements } from "@/components/announcements/SystemAnnouncements";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { useSystemProblems } from "@/components/hooks/useSystemProblems";
import { ProblemCards } from "@/components/views/system/ProblemCards";
import { ServicesSection } from "@/components/views/system/ServicesSection";
import { ServerGlance, ServerSection } from "@/components/views/system/ServerSection";
import { TraefikNodes } from "@/components/views/system/TraefikNodes";
import { WatchingNow } from "@/components/views/system/WatchingNow";
import { isDown, isMonitored } from "@/lib/systemProblems";

export function SystemView() {
  const phone = useIsMobile();
  const { services, disks, all, problems, dismissed, summary } = useSystemProblems();

  const monitored = services.filter(isMonitored);
  const running = monitored.filter((s) => !isDown(s.beats)).length;
  const runningText = monitored.length > 0 ? `${running} of ${monitored.length} services running` : "No services are monitored";

  return (
    <div className="aerie-system custom-scrollbar" data-phone={phone || undefined}>
      <header className="aerie-system-head">
        <h1>{summary.headline}</h1>
        {!phone && <p className="aerie-system-sub">{runningText}</p>}
        <SystemAnnouncements phone={phone} />
      </header>

      <ProblemCards problems={problems} dismissed={dismissed} services={services} phone={phone} />

      <WatchingNow />

      {phone ? (
        <>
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
