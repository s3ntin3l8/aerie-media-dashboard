"use client";
// ============================================================
// AERIE — System: "Watching now", up to four streams
// Needs `streams` read. Nobody watching: nothing at all.
// ============================================================
import React, { useId } from "react";
import Link from "next/link";
import { PosterTile } from "@/components/primitives";
import { useSnapshot } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { kindText, personOf, StreamProgressLine, whereText } from "@/components/streams/StreamItem";
import { atLeast, NO_LEVELS } from "@/lib/auth/sections";
import { playbackOf } from "@/lib/streams/playback";

const SHOWN = 4;

export function WatchingNow() {
  const { levels = NO_LEVELS } = usePortal();
  const streams = useSnapshot((s) => s.nowPlaying);
  const users = useSnapshot((s) => s.users);
  const headingId = useId();
  if (!atLeast(levels, "streams", "read") || !streams?.length) return null;
  return (
    <section className="aerie-system-now" aria-labelledby={headingId}>
      <div className="aerie-system-section-head">
        <h2 id={headingId}>Watching now</h2>
        <Link href="/streams">Who&apos;s watching</Link>
      </div>
      <ul>
        {streams.slice(0, SHOWN).map((s) => {
          const where = whereText(s);
          return (
            <li key={s.id}>
              <PosterTile title={s.title} kind={s.kind} cat="stream" w={52} ratio={s.kind === "track" ? 1 : 1.5} art={s.art} />
              <div>
                <h3>{personOf(s, users ?? [])}</h3>
                <p>{s.kind === "series" ? `${s.title} ${kindText(s)}`.trim() : s.title}</p>
                {where && <p>{where}</p>}
                <StreamProgressLine s={s} note={playbackOf(s).converted ? "converted" : undefined} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
