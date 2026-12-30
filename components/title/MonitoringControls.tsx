"use client";
// ============================================================
// AERIE — monitoring and searches where a title page shows them
// Only with `library` write, and for what Radarr or Sonarr holds.
// ============================================================
import React from "react";
import { usePortal } from "@/components/portal/PortalProvider";
import { MONITOR_LABEL, MonitoringSwitch } from "@/components/title/MonitoringSwitch";
import { SearchButton } from "@/components/title/SearchButton";
import { atLeast } from "@/lib/auth/sections";
import { seasonTitle } from "@/lib/media/titleText";
import type { TitleEpisode } from "@/lib/media/episodeTypes";
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import type { TitleDetail, TitleSeason } from "@/lib/media/titleTypes";

function titleTarget(title: TitleDetail): MonitorTarget | null {
  if (title.kind === "movie") return title.tmdbId ? { kind: "movie", tmdbId: title.tmdbId } : null;
  return title.tvdbId ? { kind: "series", tvdbId: title.tvdbId } : null;
}

function useManages(): boolean {
  return atLeast(usePortal().levels, "library", "write");
}

/** Whether `TitleSearch` shows a button for this title. */
export function canSearch(title: TitleDetail, manages: boolean): boolean {
  return manages && title.library != null && titleTarget(title) != null;
}

export function TitleSearch({ title, primary }: { title: TitleDetail; primary?: boolean }) {
  const manages = useManages();
  const target = titleTarget(title);
  return target && canSearch(title, manages) ? <SearchButton target={target} primary={primary} /> : null;
}

export function TitleMonitoring({ title }: { title: TitleDetail }) {
  const manages = useManages();
  const target = titleTarget(title);
  if (!manages || !title.library || !target) return null;
  return (
    <div className="monitor-row">
      <MonitoringSwitch target={target} checked={title.library.monitored} source={title} label={MONITOR_LABEL} visible />
    </div>
  );
}

export function SeasonControls({ title, season, children }: { title: TitleDetail; season: TitleSeason; children?: React.ReactNode }) {
  const manages = useManages();
  if (!manages || !title.tvdbId) return null;
  const target: MonitorTarget = { kind: "series", tvdbId: title.tvdbId, season: season.number };
  return (
    <div className="monitor-row monitor-season">
      <MonitoringSwitch target={target} checked={season.monitored} source={title} label={`${MONITOR_LABEL}, ${seasonTitle(season.number)}`} visible />
      <SearchButton target={target} className="monitor-action" />
      {children}
    </div>
  );
}

export function EpisodeControls({ title, episode, children }: { title: TitleDetail; episode: TitleEpisode; children?: React.ReactNode }) {
  const manages = useManages();
  if (!manages || !title.tvdbId || episode.monitored === undefined) return null;
  const target: MonitorTarget = { kind: "series", tvdbId: title.tvdbId, season: episode.season, episodes: [episode.episode] };
  const name = `episode ${episode.episode}`;
  return (
    <span className="monitor-episode">
      <MonitoringSwitch target={target} checked={episode.monitored} source={episode} label={`${MONITOR_LABEL}, ${name}`} />
      <SearchButton target={target} of={name} />
      {children}
    </span>
  );
}
