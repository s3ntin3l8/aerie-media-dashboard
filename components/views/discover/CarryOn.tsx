"use client";
// ============================================================
// AERIE — "Carry on watching" on the start page
// What the person stopped halfway, with a button that opens it on
// the server it was stopped on. Left out when there is nothing.
// A phone shows three until "Show all".
// ============================================================
import React, { useState } from "react";
import { useFeed } from "@/components/hooks/useFeed";
import { useLinkCtx } from "@/components/hooks/useLinkCtx";
import { Icon } from "@/components/primitives";
import { AppLink } from "@/components/portal/AppLink";
import { TitleLink } from "@/components/title/TitleLink";
import { Cover } from "@/components/views/discover/Cover";
import { Section } from "@/components/views/discover/Section";
import { mediaLinks, type MediaLink } from "@/lib/media/links";
import type { CarryOnItem } from "@/lib/media/carryOnTypes";
import "@/styles/carry-on.css";

const PHONE_SHOWS = 3;

const pad = (n: number) => String(n).padStart(2, "0");

const what = (i: CarryOnItem) => {
  if (i.kind === "movie") return i.year ? `Movie, ${i.year}` : "Movie";
  return i.episode === undefined ? "Series" : `S${pad(i.season ?? 0)}E${pad(i.episode)}`;
};

const left = (minutes: number) => (minutes < 60 ? `${minutes} min left` : `${Math.floor(minutes / 60)} h ${minutes % 60} min left`);

export function CarryOn() {
  const { items } = useFeed<CarryOnItem>("/api/discover/carry-on", true);
  const linkCtx = useLinkCtx();
  const [all, setAll] = useState(false);
  if (items.length === 0) return null;
  return (
    <Section id="carry-on" title="Carry on watching">
      <ul className={all ? "disc-carry disc-carry-all" : "disc-carry"}>
        {items.map((item) => {
          const link = mediaLinks(
            { kind: item.kind, state: "available", plexUrl: item.plexUrl, jellyfinItemId: item.jellyfinItemId },
            linkCtx,
          ).find((l) => l.role === "watch");
          return (
            <li key={item.id}>
              <Cover art={item.art} kind={item.kind} />
              <div className="disc-carry-body">
                <div className="disc-name">
                  <TitleLink kind={item.kind} tmdbId={item.tmdbId} tvdbId={item.tvdbId} art={item.art}>{item.title}</TitleLink>
                </div>
                <div className="disc-sub">{what(item)}</div>
                <div className="disc-carry-bar" role="progressbar" aria-label={`Watched of ${item.title}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.percent}>
                  <span style={{ width: `${item.percent}%` }} />
                </div>
                <div className="disc-sub">{left(item.minutesLeft)}</div>
              </div>
              {link && <Watch link={link} title={item.title} />}
            </li>
          );
        })}
      </ul>
      {items.length > PHONE_SHOWS && !all && (
        <button type="button" className="btn btn-tonal disc-carry-more" onClick={() => setAll(true)}>
          Show all
        </button>
      )}
    </Section>
  );
}

function Watch({ link, title }: { link: MediaLink; title: string }) {
  const name = `Watch ${title}`;
  const inner = (
    <>
      {/* The icon is a font ligature: without this its name is read out as a word. */}
      <span aria-hidden="true" style={{ display: "contents" }}>
        <Icon name="play_arrow" size={20} />
      </span>
      <span className="disc-carry-word">Watch</span>
    </>
  );
  return link.kind === "external" ? (
    <a className="btn btn-tonal disc-carry-watch" href={link.href} target="_blank" rel="noreferrer" aria-label={name}>{inner}</a>
  ) : (
    <AppLink className="btn btn-tonal disc-carry-watch" app={link.svc} at={link.deepPath} aria-label={name}>{inner}</AppLink>
  );
}
