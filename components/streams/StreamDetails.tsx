"use client";
// ============================================================
// AERIE — technical details: columns under a stream (desktop) and
// the phone's own page for one stream
// ============================================================
import React, { useState } from "react";
import Link from "next/link";
import { Icon, PosterTile } from "@/components/primitives";
import { StopButton } from "@/components/streams/StopStream";
import { aboutOf, kindText, personOf, StreamProgressLine, StreamSentence, StreamTitle } from "@/components/streams/StreamItem";
import { detailGroups, type DetailRow } from "@/lib/streams/details";
import type { NowPlaying } from "@/lib/types";

function Mark({ row }: { row: DetailRow }) {
  return row.problem ? (
    <>
      <span aria-hidden="true"><Icon name="warning" size={16} /></span>
      <span className="sr-only">Problem: </span>
    </>
  ) : null;
}

export function StreamColumns({ s }: { s: NowPlaying }) {
  const groups = detailGroups(s);
  if (groups.length === 0) return null;
  return (
    <div className="aerie-watch-details">
      {groups.map((group) => (
        <div key={group.title}>
          <h3>{group.title}</h3>
          <ul>
            {group.rows.map((row) =>
              row.line === "" ? null : (
                <li key={row.label} data-problem={row.problem || undefined}>
                  <Mark row={row} />
                  {row.line ?? row.value}
                </li>
              ),
            )}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** Keeps the page open while the data refreshes; says so once the stream is gone. */
export function StreamPage({ id, streams, users, onStop }: {
  id: string;
  streams: NowPlaying[];
  users: { id: string; name: string }[];
  onStop: (s: NowPlaying, person: string) => void;
}) {
  const current = streams.find((s) => s.id === id);
  // The last reading, so an ended stream keeps its name.
  const [last, setLast] = useState(current);
  if (current && current !== last) setLast(current);
  const s = current ?? (last?.id === id ? last : undefined);
  const rows = current ? detailGroups(current).flatMap((g) => g.rows) : [];

  return (
    <div className="aerie-watch custom-scrollbar" data-phone>
      <Link href="/streams" className="aerie-watch-back">
        <span aria-hidden="true"><Icon name="chevron_left" size={20} /></span>
        Who&apos;s watching
      </Link>
      {s && (
        <div className="aerie-watch-pagehead">
          <PosterTile title={s.title} kind={s.kind} cat="stream" w={84} ratio={s.kind === "track" ? 1 : 1.5} art={s.art} />
          <div>
            <h1 className="aerie-watch-person">{personOf(s, users)}</h1>
            <p className="aerie-watch-title">
              <StreamTitle s={s} /> <span>{kindText(s)}</span>
            </p>
            {aboutOf(s) && <p className="aerie-watch-where">{aboutOf(s)}</p>}
            {current && <StreamProgressLine s={current} rate />}
          </div>
        </div>
      )}
      {current ? (
        <>
          <StreamSentence s={current} />
          <dl className="aerie-watch-rows">
            {rows.map((row) => (
              <div key={row.label} data-problem={row.problem || undefined}>
                <dt>{row.label}</dt>
                <dd>
                  <Mark row={row} />
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
          {current.canStop && (
            <StopButton person={personOf(current, users)} title={current.title} onClick={() => onStop(current, personOf(current, users))} />
          )}
        </>
      ) : (
        <>
          {!s && <h1 className="sr-only">Stream details</h1>}
          <p className="aerie-watch-note" role="status">This stream has ended.</p>
        </>
      )}
    </div>
  );
}
