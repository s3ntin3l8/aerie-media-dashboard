"use client";
// ============================================================
// AERIE — a series' seasons; episodes are read when one is opened
// and again whenever the title is, so a download shows up.
// ============================================================
import React, { useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { Icon } from "@/components/primitives";
import { Loading, SkeletonLine } from "@/components/Skeleton";
import { EpisodeSlot, SeasonSlot } from "@/components/title/slots";
import { useTitlePage } from "@/components/title/TitleContext";
import { Unfold } from "@/components/Unfold";
import { fmtBytes } from "@/lib/format";
import { dateText, seasonState, seasonTitle } from "@/lib/media/titleText";
import type { SeasonEpisodes, TitleEpisode } from "@/lib/media/episodeTypes";
import type { TitleDetail, TitleSeason } from "@/lib/media/titleTypes";

function useEpisodes(tvdbId: number, season: number, open: boolean, version: number): SeasonEpisodes | null {
  const viewerUrl = useViewerUrl();
  const [answer, setAnswer] = useState<SeasonEpisodes | null>(null);
  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    // A failed re-read keeps the list that is there.
    const failed = () => setAnswer((a) => (a?.ok ? a : { episodes: [], ok: false }));
    fetch(viewerUrl(`/api/media/episodes?seriesId=${tvdbId}&season=${season}`), { cache: "no-store", signal: ctrl.signal })
      .then(async (res) => {
        const body = res.ok ? ((await res.json()) as SeasonEpisodes) : null;
        if (body?.ok) setAnswer(body);
        else failed();
      })
      .catch(() => {
        if (!ctrl.signal.aborted) failed();
      });
    return () => ctrl.abort();
  }, [tvdbId, season, open, version, viewerUrl]);
  return answer;
}

function episodeState(e: TitleEpisode, now: number): { text: string; tone: string } {
  if (e.hasFile) return { text: "Ready to watch", tone: "ready" };
  const airs = e.airDate ? Date.parse(e.airDate) : Number.NaN;
  if (!e.airDate || airs > now) return { text: "Not out yet", tone: "off" };
  return { text: "Not here", tone: "off" };
}

function EpisodeRow({ title, episode, manages }: { title: TitleDetail; episode: TitleEpisode; manages: boolean }) {
  // Read once per row, so rendering stays pure.
  const [now] = useState(() => Date.now());
  const state = episodeState(episode, now);
  return (
    <li className="title-episode">
      <span className="title-episode-number">{episode.episode}</span>
      <div>
        <strong>{episode.title ?? `Episode ${episode.episode}`}</strong>
        <span>{[dateText(episode.airDate), manages && episode.monitored === false ? "Not monitored" : undefined].filter(Boolean).join(", ")}</span>
      </div>
      <span className={`title-state title-state--${state.tone}`}>{state.text}</span>
      <EpisodeSlot title={title} episode={episode} />
    </li>
  );
}

export const EPISODE_SHAPES = 8;

/** As many rows as there are episodes, up to a screenful; one when the count is not known. */
function EpisodesPlaceholder({ count }: { count: number }) {
  return (
    <Loading hold label="Loading episodes">
      <ul>
        {Array.from({ length: Math.max(1, Math.min(count, EPISODE_SHAPES)) }, (_, i) => (
          <li key={i} className="title-episode">
            <span className="title-episode-number" />
            <div>
              <strong>
                <SkeletonLine w="45%" />
              </strong>
              <span>
                <SkeletonLine w="25%" />
              </span>
            </div>
          </li>
        ))}
      </ul>
    </Loading>
  );
}

function Season({ title, season, manages }: { title: TitleDetail; season: TitleSeason; manages: boolean }) {
  const [open, setOpen] = useState(false);
  const { version } = useTitlePage();
  const answer = useEpisodes(title.tvdbId!, season.number, open, version);
  const state = seasonState(season);
  const name = seasonTitle(season.number);
  const panel = `title-season-${season.number}`;
  return (
    <li className="title-season">
      <h3>
        <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen((o) => !o)}>
          <Icon name={open ? "expand_less" : "expand_more"} size={22} />
          <span className="title-season-name">{name}</span>
          <span className="title-season-count">
            {[
              `${season.totalEpisodeCount} ${season.totalEpisodeCount === 1 ? "episode" : "episodes"}`,
              season.sizeBytes ? fmtBytes(season.sizeBytes) : undefined,
              manages && !season.monitored ? "Not monitored" : undefined,
            ]
              .filter(Boolean)
              .join(", ")}
          </span>
          <span className={`title-state title-state--${state.tone}`}>
            {state.tone === "ready" && <Icon name="check" size={16} />}
            {state.text}
          </span>
        </button>
      </h3>
      <div id={panel} hidden={!open}>
        {open && (
          <Unfold>
            <SeasonSlot title={title} season={season} episodes={answer?.episodes} />
            {!answer ? (
              <EpisodesPlaceholder count={season.totalEpisodeCount} />
            ) : !answer.ok ? (
              <p className="title-note" role="status">The episodes can’t be shown right now.</p>
            ) : answer.episodes.length === 0 ? (
              <p className="title-note">No episodes are listed yet.</p>
            ) : (
              <ul aria-label={`Episodes of ${name}`}>
                {answer.episodes.map((e) => (
                  <EpisodeRow key={e.episode} title={title} episode={e} manages={manages} />
                ))}
              </ul>
            )}
          </Unfold>
        )}
      </div>
    </li>
  );
}

/** Newest first, the specials last. */
export function Seasons({ title, manages }: { title: TitleDetail; manages: boolean }) {
  const seasons = [...(title.library?.seasons ?? [])].sort((a, b) => (a.number === 0 ? 1 : b.number === 0 ? -1 : b.number - a.number));
  if (seasons.length === 0 || !title.tvdbId) return null;
  return (
    <section className="title-section" aria-labelledby="title-seasons">
      <h2 id="title-seasons">Seasons</h2>
      <ul className="title-seasons">
        {seasons.map((s) => (
          <Season key={s.number} title={title} season={s} manages={manages} />
        ))}
      </ul>
    </section>
  );
}
