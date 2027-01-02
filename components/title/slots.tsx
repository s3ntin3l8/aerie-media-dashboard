"use client";
// ============================================================
// AERIE — where a title page takes what comes later
// Those not filled render nothing yet. A feature puts its own component
// (in its own file) inside, and reads useTitlePage().
// ============================================================
import React from "react";
import { TitleReport } from "@/components/issues/TitleReport";
import { FollowButton } from "@/components/title/FollowButton";
import { TrailerButton } from "@/components/title/TrailerButton";
import { ReplacementStatus } from "@/components/title/ReplacementStatus";
import { EpisodeRelease, SeasonRelease } from "@/components/title/ReleaseButtons";
import { EpisodeControls, SeasonControls, TitleSearch } from "@/components/title/MonitoringControls";
import { EpisodeSubtitles, MovieSubtitles, SeasonSubtitles } from "@/components/title/Subtitles";
import type { TitleDetail, TitleSeason } from "@/lib/media/titleTypes";
import type { TitleEpisode } from "@/lib/media/episodeTypes";

/** Beside Watch and Request; without the search where that is the main action. */
export function ExtraActions({ title, search = true }: { title: TitleDetail; search?: boolean }): React.ReactNode {
  return (
    <>
      {search && <TitleSearch title={title} />}
      <FollowButton title={title} />
      <TitleReport title={title} />
    </>
  );
}

/** After every other action, the links into the apps too. */
export function LastActions({ title }: { title: TitleDetail }): React.ReactNode {
  return <TrailerButton title={title} />;
}

/** Sections below the title's own. */
export function ExtraSections({ title }: { title: TitleDetail }): React.ReactNode {
  return (
    <>
      <ReplacementStatus title={title} />
      <MovieSubtitles title={title} />
    </>
  );
}

/** In an opened season, above its episodes. */
export function SeasonSlot({
  title,
  season,
  episodes,
}: {
  title: TitleDetail;
  season: TitleSeason;
  episodes?: TitleEpisode[];
}): React.ReactNode {
  return (
    <>
      <SeasonControls title={title} season={season}>
        <SeasonRelease title={title} season={season} episodes={episodes} />
      </SeasonControls>
      <SeasonSubtitles title={title} season={season} />
    </>
  );
}

/** At the end of an episode's row. */
export function EpisodeSlot({ title, episode }: { title: TitleDetail; episode: TitleEpisode }): React.ReactNode {
  return (
    <>
      <EpisodeControls title={title} episode={episode}>
        <EpisodeRelease title={title} episode={episode} />
      </EpisodeControls>
      <EpisodeSubtitles title={title} episode={episode} />
    </>
  );
}
