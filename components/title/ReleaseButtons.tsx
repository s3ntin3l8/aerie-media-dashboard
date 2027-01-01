"use client";
// ============================================================
// AERIE — the "Choose a release" buttons of a title's page
// Only with `library` write, and for what Radarr or Sonarr holds.
// ============================================================
import React from "react";
import { Icon } from "@/components/primitives";
import { usePortal } from "@/components/portal/PortalProvider";
import { LazyReleasePicker } from "@/components/modals/LazyReleasePicker";
import { useChooseRelease, type ReleaseChoice } from "@/components/title/ReleaseProvider";
import { atLeast } from "@/lib/auth/sections";
import { currentOf, seasonFile } from "@/lib/media/releaseText";
import { seasonTitle } from "@/lib/media/titleText";
import type { TitleEpisode } from "@/lib/media/episodeTypes";
import type { TitleDetail, TitleSeason } from "@/lib/media/titleTypes";

const LABEL = "Choose a release";

const named = (title: TitleDetail) => title.title ?? "This title";

function useManages(title: TitleDetail): boolean {
  return atLeast(usePortal().levels, "library", "write") && title.library != null;
}

function Choose({ choice, className, of }: { choice: ReleaseChoice; className: string; of?: string }) {
  const open = useChooseRelease();
  return (
    <button type="button" className={`btn ${className}`} aria-label={of ? `${LABEL} for ${of}` : undefined} title={of ? LABEL : undefined} onClick={() => open(choice)} {...LazyReleasePicker.preloadOn}>
      <Icon name="list" size={18} />
      {!of && ` ${LABEL}`}
    </button>
  );
}

export function MovieRelease({ title, primary }: { title: TitleDetail; primary?: boolean }) {
  const manages = useManages(title);
  if (!manages || title.kind !== "movie" || !title.tmdbId) return null;
  const file = title.library!.file;
  return (
    <Choose
      className={`${primary ? "btn-primary" : "btn-secondary"} title-action`}
      choice={{
        target: { kind: "movie", tmdbId: title.tmdbId },
        title: [named(title), title.year].filter(Boolean).join(", "),
        current: file ? currentOf(file) : undefined,
      }}
    />
  );
}

export function SeasonRelease({ title, season, episodes }: { title: TitleDetail; season: TitleSeason; episodes?: TitleEpisode[] }) {
  const manages = useManages(title);
  if (!manages || !title.tvdbId) return null;
  return (
    <Choose
      className="btn-secondary"
      choice={{
        target: { kind: "series", tvdbId: title.tvdbId, season: season.number },
        title: `${named(title)}, ${seasonTitle(season.number)}`,
        current: seasonFile(episodes ?? []),
      }}
    />
  );
}

export function EpisodeRelease({ title, episode }: { title: TitleDetail; episode: TitleEpisode }) {
  const manages = useManages(title);
  if (!manages || !title.tvdbId) return null;
  return (
    <Choose
      className="btn-secondary btn-icon"
      of={`episode ${episode.episode}`}
      choice={{
        target: { kind: "series", tvdbId: title.tvdbId, season: episode.season, episodes: [episode.episode] },
        title: [`${named(title)}, ${seasonTitle(episode.season)}, episode ${episode.episode}`, episode.title].filter(Boolean).join(": "),
        current: episode.file ? currentOf(episode.file) : undefined,
      }}
    />
  );
}
