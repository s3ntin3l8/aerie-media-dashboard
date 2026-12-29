"use client";
// ============================================================
// AERIE — "You're watching" on the start page
// The person's own streams, from the snapshot: the row goes with the
// first poll after playback ends. It needs no `streams` level.
// ============================================================
import React, { useState } from "react";
import { ReportButton, ReportProblem, type ReportTarget } from "@/components/issues/ReportProblem";
import { usePortal } from "@/components/portal/PortalProvider";
import { useData } from "@/components/portal/DataProvider";
import { Cover } from "@/components/views/discover/Cover";
import { TitleLink } from "@/components/title/TitleLink";
import { atLeast } from "@/lib/auth/sections";
import type { NowPlaying } from "@/lib/types";

/** What can be reported of a stream; null without an id the server can look the title up by. */
function reportTarget(s: NowPlaying): ReportTarget | null {
  if (s.kind === "movie") return s.tmdbId ? { kind: "movie", tmdbId: s.tmdbId, title: s.title } : null;
  // An episode's TMDB id is the episode's own, so a series goes by its TVDB id.
  return s.kind === "series" && s.tvdbId ? { kind: "series", tvdbId: s.tvdbId, title: s.title, season: s.season, episode: s.episode } : null;
}

export function YoureWatching({ userId }: { userId: string }) {
  const streams = useData().nowPlaying.filter((s) => s.portalUser === userId);
  const { levels } = usePortal();
  const write = atLeast(levels, "requests", "write");
  // Kept here: playback may end while the dialog is open.
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const dialog = reporting && <ReportProblem target={reporting} onClose={() => setReporting(null)} />;
  if (streams.length === 0) return dialog;
  return (
    <>
      <section className="disc-section" aria-label="You're watching">
        <ul className="disc-watching">
          {streams.map((s) => {
            const pct = Math.round(Math.min(1, Math.max(0, s.pos)) * 100);
            const target = write ? reportTarget(s) : null;
            return (
              <li key={s.id}>
                <Cover art={s.art} kind={s.kind} />
                <div>
                  <div className="disc-sub">You&apos;re watching</div>
                  <div className="disc-name">
                    <TitleLink kind={s.kind} tmdbId={s.tmdbId} tvdbId={s.tvdbId}>{s.title}</TitleLink>
                  </div>
                  <div className="disc-progress" role="progressbar" aria-label={`${s.title}: progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                    <span style={{ width: `${pct}%` }} />
                  </div>
                  {target && <ReportButton title={s.title} onClick={() => setReporting(target)} />}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      {dialog}
    </>
  );
}
