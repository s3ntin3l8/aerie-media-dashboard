"use client";
// ============================================================
// AERIE — where a title page takes what comes later
// Those not filled render nothing yet. A feature puts its own component
// (in its own file) inside, and reads useTitlePage().
// ============================================================
import type React from "react";
import { FollowButton } from "@/components/title/FollowButton";
import { EpisodeControls, SeasonControls, TitleSearch } from "@/components/title/MonitoringControls";
import type { TitleDetail, TitleSeason } from "@/lib/media/titleTypes";
import type { TitleEpisode } from "@/lib/media/episodeTypes";

/** Beside Watch and Request. */
export function ExtraActions({ title }: { title: TitleDetail }): React.ReactNode {
  return (
    <>
      <TitleSearch title={title} />
      <FollowButton title={title} />
    </>
  );
}

/** Sections below the title's own. */
export function ExtraSections(_props: { title: TitleDetail }): React.ReactNode {
  return null;
}

/** In an opened season, above its episodes. */
export function SeasonSlot({ title, season }: { title: TitleDetail; season: TitleSeason }): React.ReactNode {
  return <SeasonControls title={title} season={season} />;
}

/** At the end of an episode's row. */
export function EpisodeSlot({ title, episode }: { title: TitleDetail; episode: TitleEpisode }): React.ReactNode {
  return <EpisodeControls title={title} episode={episode} />;
}
