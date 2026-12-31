"use client";
// The row on Discover: what is leaving soon, and until when. Not there when nothing is.
import React from "react";
import { useLeaving } from "@/components/leaving/useLeaving";
import { TitleLink } from "@/components/title/TitleLink";
import { Cover } from "@/components/views/discover/Cover";
import { Section } from "@/components/views/discover/Section";
import { dayText } from "@/lib/media/leavingTypes";

export function LeavingRow() {
  const items = useLeaving(true).data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <Section id="leaving" title="Leaving soon">
      {/* On a phone this scrolls sideways, so the keyboard must be able to reach it. */}
      <ul className="disc-row" tabIndex={0} aria-label="Leaving soon">
        {items.map((item) => (
          <li key={`${item.kind}:${item.externalId}`}>
            <Cover art={item.poster} kind={item.kind} />
            <div className="disc-name">
              <TitleLink kind={item.kind} tmdbId={item.tmdbId} tvdbId={item.kind === "series" ? item.externalId : undefined}>
                {item.title}
              </TitleLink>
            </div>
            <div className="disc-sub">Until {dayText(item.until)}</div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
