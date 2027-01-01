"use client";
import React from "react";
import { Cover } from "@/components/views/discover/Cover";
import { Section } from "@/components/views/discover/Section";
import { TitleLink } from "@/components/title/TitleLink";
import { useHydrated } from "@/components/hooks/useHydrated";
import { comingSoon } from "@/lib/discoverView";
import { formatDay, localToday } from "@/lib/days";
import type { UpcomingItem } from "@/lib/types";

export function ComingSoon({ upcoming }: { upcoming: UpcomingItem[] }) {
  // Until then the browser's day is unknown to the server: both render the calendar's dates.
  const hydrated = useHydrated();
  const items = comingSoon(upcoming, hydrated ? localToday() : null);
  if (items.length === 0) return null;
  return (
    <Section id="soon" title="Coming soon">
      <ul className="disc-soon">
        {items.map((item) => (
          <li key={item.id}>
            {/* The text below says the date too. */}
            <div className="disc-date" aria-hidden="true">
              <strong>{formatDay(item.day, { day: "numeric" })}</strong>
              <span>{formatDay(item.day, { month: "short" })}</span>
            </div>
            <Cover art={item.art} kind={item.kind} />
            <div>
              <div className="disc-name">
                <TitleLink kind={item.kind} tmdbId={item.tmdbId} tvdbId={item.tvdbId} art={item.art}>{item.title}</TitleLink>
              </div>
              {item.episode && <div className="disc-sub">{item.episode}</div>}
              <div className="disc-sub">{item.when}</div>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
