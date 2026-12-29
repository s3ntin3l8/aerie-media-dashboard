"use client";
// ============================================================
// AERIE — where a title page takes what comes later
// Each renders nothing yet. A feature puts its own component
// (in its own file) inside, and reads useTitlePage().
// ============================================================
import React from "react";
import { TitleReport } from "@/components/issues/TitleReport";
import { FollowButton } from "@/components/title/FollowButton";
import type { TitleDetail, TitleSeason } from "@/lib/media/titleTypes";
import type { TitleEpisode } from "@/lib/media/episodeTypes";

/** Beside Watch and Request. */
export function ExtraActions({ title }: { title: TitleDetail }): React.ReactNode {
  return (
    <>
      <FollowButton title={title} />
      <TitleReport title={title} />
    </>
  );
}

/** Sections below the title's own. */
export function ExtraSections(_props: { title: TitleDetail }): React.ReactNode {
  return null;
}

/** In an opened season, above its episodes. */
export function SeasonSlot(_props: { title: TitleDetail; season: TitleSeason }): React.ReactNode {
  return null;
}

/** At the end of an episode's row. */
export function EpisodeSlot(_props: { title: TitleDetail; episode: TitleEpisode }): React.ReactNode {
  return null;
}
