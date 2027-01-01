"use client";
import React from "react";
import { Cover } from "@/components/views/discover/Cover";
import { Section } from "@/components/views/discover/Section";
import { TitleLink } from "@/components/title/TitleLink";
import { newHereLine } from "@/lib/discoverView";
import { localToday } from "@/lib/days";
import type { NewHereItem } from "@/lib/data/newHere";

/** Filled after mount (it has its own route), so "yesterday" is the viewer's yesterday. */
export function NewHere({ items }: { items: NewHereItem[] }) {
  if (items.length === 0) return null;
  const today = localToday();
  return (
    <Section id="new" title="New here">
      {/* On a phone this scrolls sideways, so the keyboard must be able to reach it. */}
      <ul className="disc-row" tabIndex={0} aria-label="New here">
        {items.map((item) => (
          <li key={item.id}>
            <Cover art={item.art} kind={item.kind} />
            <div className="disc-name">
              <TitleLink kind={item.kind} tmdbId={item.tmdbId} tvdbId={item.tvdbId} art={item.art}>{item.title}</TitleLink>
            </div>
            <div className="disc-sub">{newHereLine(item, today)}</div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
