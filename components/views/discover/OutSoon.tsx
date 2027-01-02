"use client";
// "Out soon": movies and series that are still to be released, by date.
import React from "react";
import Link from "next/link";
import { useFeed } from "@/components/hooks/useFeed";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { PosterRowPlaceholder } from "@/components/views/discover/Placeholders";
import { TitleRow, type TitleAnswers } from "@/components/views/discover/TitleRow";
import { localToday } from "@/lib/days";
import { outSoon, releaseLine, SOON_SHOWN } from "@/lib/discoverBrowse";
import type { DiscoverItem } from "@/lib/types";

/** For someone with `requests` read. */
export function OutSoon(answers: Omit<TitleAnswers, "line">) {
  const viewerUrl = useViewerUrl();
  const { items, loading } = useFeed<DiscoverItem>(viewerUrl("/api/discover/soon"), true);
  if (loading) return <PosterRowPlaceholder id="out" title="Out soon" answer />;
  return (
    <TitleRow
      id="out"
      title="Out soon"
      // The list arrives after the page, so the day is the browser's.
      items={outSoon(items, localToday()).slice(0, SOON_SHOWN)}
      line={releaseLine}
      action={<Link href="/discover/soon" className="disc-more">See all</Link>}
      {...answers}
    />
  );
}
