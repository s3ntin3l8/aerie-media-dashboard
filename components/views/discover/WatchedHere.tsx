"use client";
import React from "react";
import { Cover } from "@/components/views/discover/Cover";
import { Section } from "@/components/views/discover/Section";
import { TitleLink } from "@/components/title/TitleLink";
import type { WatchedItem } from "@/lib/data/watchedHere";

/** One or two posters would say little, and point at the few who watched them. */
const MIN_SHOWN = 3;

export function WatchedHere({ items }: { items: WatchedItem[] }) {
  if (items.length < MIN_SHOWN) return null;
  return (
    <Section id="watched" title="Watched here this week">
      {/* On a phone this scrolls sideways, so the keyboard must be able to reach it. */}
      <ul className="disc-row" tabIndex={0} aria-label="Watched here this week">
        {items.map((item) => (
          <li key={item.id}>
            <Cover art={item.art} kind={item.kind} />
            <div className="disc-name">
              <TitleLink kind={item.kind} tmdbId={item.tmdbId} tvdbId={item.tvdbId} art={item.art}>{item.title}</TitleLink>
            </div>
            <div className="disc-sub">{`${item.kind === "series" ? "Series" : "Movie"}${item.year ? `, ${item.year}` : ""}`}</div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
