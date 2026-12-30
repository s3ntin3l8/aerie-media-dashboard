"use client";
// The wide picture, the title, what it is, its state in words and the overview.
import React, { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/primitives";
import { libraryHref } from "@/components/library/memory";
import { duration, seasonCount, timeLeft, titleState } from "@/lib/media/titleText";
import type { TitleDetail } from "@/lib/media/titleTypes";

const ICON = { ready: "check", way: "download", waiting: "schedule", off: null } as const;

function facts(t: TitleDetail): string {
  const series = t.kind === "series";
  return [
    series ? "Series" : "Movie",
    t.year,
    series ? (t.library?.seasons?.length ? seasonCount(t.library.seasons) : undefined) : t.runtime ? duration(t.runtime) : undefined,
  ]
    .filter(Boolean)
    .join(", ");
}

export function DownloadBar({ title }: { title: TitleDetail }) {
  const download = title.library?.download;
  if (!download) return null;
  const left = timeLeft(download.etaSec);
  const pct = Math.round(download.pct);
  return (
    <div className="title-download">
      <div className="title-bar" role="progressbar" aria-label="Download progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <span style={{ width: `${pct}%` }} />
      </div>
      <p>
        <span>{pct}%</span>
        {left && <span>{left}</span>}
      </p>
    </div>
  );
}

export function TitleHeader({ title, children }: { title: TitleDetail; children?: React.ReactNode }) {
  const [failed, setFailed] = useState<string>();
  const state = titleState(title);
  // A series with some episodes is not downloading, so it gets no download arrow.
  const icon = title.library?.state === "partial" ? null : ICON[state.tone];
  const image = title.background && title.background !== failed ? title.background : undefined;
  return (
    <header className={image ? "title-hero" : "title-hero title-hero--plain"}>
      {image && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="title-hero-image" src={image} alt="" onError={() => setFailed(image)} />
          <div className="title-hero-shade" />
        </>
      )}
      <div className="title-hero-body">
        <Link href={libraryHref()} className="title-back" scroll={false}>
          <Icon name="chevron_left" size={20} /> Back
        </Link>
        <h1>{title.title ?? "This title"}</h1>
        <p className="title-facts">{facts(title)}</p>
        <p className={`title-state title-state--${state.tone}`}>
          {icon && <Icon name={icon} size={18} />}
          {state.text}
        </p>
        <DownloadBar title={title} />
        {title.overview && <p className="title-overview">{title.overview}</p>}
        {children}
      </div>
    </header>
  );
}
