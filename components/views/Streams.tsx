"use client";
// ============================================================
// AERIE — Who's watching, one tree for desktop and phone
// Needs `streams` read. Technical details need `system` write; the
// server sends their fields to nobody else (lib/data/scrub.ts).
// A phone shows them on a page of their own (?stream=<id>).
// ============================================================
import React, { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Icon } from "@/components/primitives";
import { useData } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { EarlierToday } from "@/components/streams/EarlierToday";
import { personOf, StreamItem } from "@/components/streams/StreamItem";
import { StreamColumns, StreamPage } from "@/components/streams/StreamDetails";
import { StopButton, StopStreamDialog, type StopTarget } from "@/components/streams/StopStream";
import { setStreamDetails, useDetailsSwitch } from "@/components/streams/useDetailsSwitch";
import { WatchStats } from "@/components/streams/WatchStats";
import { fmtMbps } from "@/lib/streams/details";
import { sourceFromAlias } from "@/lib/sourceAlias";
import { atLeast, NO_LEVELS } from "@/lib/auth/sections";
import type { NowPlaying } from "@/lib/types";

const WORDS = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

function headline(streams: NowPlaying[]): string {
  const people = new Set(streams.map((s) => s.portalUser ?? s.user)).size;
  if (people === 0) return "Nobody is watching.";
  if (people === 1) return "One person is watching.";
  return `${WORDS[people] ?? people} people are watching.`;
}

/** The total comes from Tautulli, so it is left out when something plays from elsewhere. */
function Total({ streams, bandwidth }: { streams: NowPlaying[]; bandwidth: { totalMbps: number; wanMbps: number } | null }) {
  const total = bandwidth && fmtMbps(bandwidth.totalMbps);
  if (!bandwidth || !total || streams.length === 0 || streams.some((s) => sourceFromAlias(s.src) !== "plex")) return null;
  const wan = fmtMbps(bandwidth.wanMbps);
  return (
    <p className="aerie-watch-total">
      <strong>{total} Mbps</strong>
      <span>{wan ? `${wan} Mbps over the internet` : "None of it over the internet"}</span>
    </p>
  );
}

export function Streams() {
  const { nowPlaying, users = [], bandwidth } = useData();
  const { levels = NO_LEVELS, role, user } = usePortal();
  const phone = useIsMobile();
  const picked = useSearchParams().get("stream");
  const saved = useDetailsSwitch();
  // A link to one stream's details opens them on a wide screen too, until switched.
  const [linked, setLinked] = useState(Boolean(picked));
  const [stopping, setStopping] = useState<StopTarget | null>(null);
  const askToStop = (s: NowPlaying, person: string) => setStopping({ s, person });
  // Outside the list: the stream leaves it once stopped, and the answer must stay.
  const dialog = stopping && <StopStreamDialog target={stopping} onClose={() => setStopping(null)} />;

  const streams = atLeast(levels, "streams", "read") ? nowPlaying : nowPlaying.filter((s) => s.portalUser === user.id);
  const technical = atLeast(levels, "system", "write");
  const details = technical && !phone && (saved || linked);

  if (phone && technical && picked) {
    return (
      <>
        <StreamPage id={picked} streams={streams} users={users} onStop={askToStop} />
        {dialog}
      </>
    );
  }

  const back = atLeast(levels, "system", "write") ? { href: "/system", label: "System" } : { href: "/", label: "Back" };
  return (
    <div className="aerie-watch custom-scrollbar" data-phone={phone || undefined}>
      <Link href={back.href} className="aerie-watch-back">
        <span aria-hidden="true"><Icon name="chevron_left" size={20} /></span>
        {back.label}
      </Link>
      <header className="aerie-watch-head">
        <h1>{headline(streams)}</h1>
        {technical && !phone && (
          <button
            type="button"
            role="switch"
            aria-checked={details}
            className="aerie-watch-switch"
            onClick={() => {
              setLinked(false);
              // Or a reload would switch them on again, whatever the device remembers.
              if (picked) window.history.replaceState(null, "", "/streams");
              setStreamDetails(!details);
            }}
          >
            Technical details
            <span aria-hidden="true" />
          </button>
        )}
        <Total streams={streams} bandwidth={bandwidth} />
      </header>

      {streams.length > 0 && (
        <ul className="aerie-watch-list">
          {streams.map((s) => (
            <li key={s.id}>
              <StreamItem
                s={s}
                person={personOf(s, users)}
                href={phone && technical ? `/streams?stream=${encodeURIComponent(s.id)}` : undefined}
                about={details}
              />
              {details && <StreamColumns s={s} />}
              {details && s.canStop && (
                <StopButton person={personOf(s, users)} title={s.title} onClick={() => askToStop(s, personOf(s, users))} />
              )}
            </li>
          ))}
        </ul>
      )}

      <EarlierToday names={role === "admin"} />
      <WatchStats names={role === "admin"} />
      {dialog}
    </div>
  );
}
