"use client";
// ============================================================
// AERIE — "You're watching" on the start page
// The person's own streams, from the snapshot: the row goes with the
// first poll after playback ends. It needs no `streams` level.
// ============================================================
import React from "react";
import { useData } from "@/components/portal/DataProvider";
import { Cover } from "@/components/views/discover/Cover";
import { TitleLink } from "@/components/title/TitleLink";

export function YoureWatching({ userId }: { userId: string }) {
  const streams = useData().nowPlaying.filter((s) => s.portalUser === userId);
  if (streams.length === 0) return null;
  return (
    <section className="disc-section" aria-label="You're watching">
      <ul className="disc-watching">
        {streams.map((s) => {
          const pct = Math.round(Math.min(1, Math.max(0, s.pos)) * 100);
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
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
