"use client";
// ============================================================
// AERIE — the subtitles of a title page: what is there, what is
// missing and, with `library` write, "Get subtitles".
// ============================================================
import React, { useEffect, useRef, useState } from "react";
import { getSubtitles } from "@/app/(portal)/library/subtitle-actions";
import { Icon } from "@/components/primitives";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { usePortal } from "@/components/portal/PortalProvider";
import { useTitlePage } from "@/components/title/TitleContext";
import { reloadSubtitles, useSubtitles } from "@/components/title/useSubtitles";
import { atLeast } from "@/lib/auth/sections";
import type { TitleEpisode } from "@/lib/media/episodeTypes";
import { searchText, type SubtitleData, type SubtitleItem, type SubtitleRequest } from "@/lib/media/subtitleTypes";
import type { TitleDetail, TitleSeason } from "@/lib/media/titleTypes";
import { BusyButton } from "@/components/BusyButton";
import "@/styles/subtitles.css";

type Target = Omit<SubtitleRequest, "language">;

const urlOf = (t: Target) => `/api/media/subtitles?kind=${t.kind}&id=${t.id}${t.season === undefined ? "" : `&season=${t.season}`}`;

const downText = (data: SubtitleData) =>
  data.down ? `${data.down} didn’t respond, so subtitles can’t be checked.` : "Subtitles can’t be checked right now.";

/** What one movie or episode has and lacks, with the searches for it. */
function Languages({ target, item, data, of }: { target: Target; item: SubtitleItem; data: SubtitleData; of?: string }) {
  const { levels } = usePortal();
  const { refresh } = useTitlePage();
  const viewerUrl = useViewerUrl();
  const canGet = atLeast(levels, "library", "write");
  const [sending, setSending] = useState<string | null>(null);
  const [refused, setRefused] = useState<string>();
  const searches = data.searches.filter((s) => s.episode === target.episode);

  // A search that ends with the subtitle here changes the title: read it again.
  const running = useRef(new Set<string>());
  useEffect(() => {
    for (const s of searches) {
      if (s.state === "searching") running.current.add(s.key);
      else if (running.current.delete(s.key) && s.state === "found") refresh();
    }
  });

  async function get(language: string) {
    setSending(language);
    setRefused(undefined);
    try {
      const result = await getSubtitles({ ...target, language });
      if (!result.ok) setRefused(result.message);
      // A quick search may be over before the first read shows it as running.
      else running.current.add(language);
      await reloadSubtitles(viewerUrl(urlOf(target)));
    } catch {
      setRefused("The search didn’t work. Please try again.");
    } finally {
      setSending(null);
    }
  }

  return (
    <div className="subs">
      <p className="subs-has">
        <Icon name="subtitles" size={18} />
        <span>{item.has.length > 0 ? item.has.join(", ") : "No subtitles yet"}</span>
      </p>
      {item.missing.length > 0 && (
        <ul className="subs-missing" aria-label={of ? `Missing subtitles of ${of}` : "Missing subtitles"}>
          {item.missing.map((m) => {
            const busy = sending === m.key || searches.some((s) => s.key === m.key && s.state === "searching");
            return (
              <li key={m.key}>
                <span>{m.name} is missing</span>
                {canGet && (
                  <BusyButton
                    className="btn btn-tonal"
                    busy={busy}
                    busyText="Looking"
                    // The name starts with the visible words, for voice control.
                    aria-label={`Get subtitles in ${m.name}${of ? ` for ${of}` : ""}`}
                    onClick={() => void get(m.key)}
                  >
                    <Icon name="download" size={18} /> Get subtitles
                  </BusyButton>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div role="status">
        {searches.map((s) => (
          <p key={s.key} className={`subs-note subs-note--${s.state}`}>
            {searchText(s)}
            {s.reason ? ` (${s.reason})` : ""}
          </p>
        ))}
        {refused && <p className="subs-note subs-note--failed">{refused}</p>}
      </div>
    </div>
  );
}

function Movie({ title }: { title: TitleDetail }) {
  const target: Target = { kind: "movie", id: title.tmdbId! };
  const { version } = useTitlePage();
  const viewerUrl = useViewerUrl();
  const data = useSubtitles(viewerUrl(urlOf(target)), version);
  if (!data?.configured || (data.ok && data.items.length === 0)) return null;
  return (
    <section className="title-section" aria-labelledby="title-subtitles">
      <h2 id="title-subtitles">Subtitles</h2>
      {data.ok ? (
        <Languages target={target} item={data.items[0]} data={data} />
      ) : (
        <p className="title-note">{downText(data)}</p>
      )}
    </section>
  );
}

export function MovieSubtitles({ title }: { title: TitleDetail }) {
  const { levels } = usePortal();
  if (title.kind !== "movie" || !title.tmdbId || !atLeast(levels, "library", "read")) return null;
  return <Movie title={title} />;
}

function Episode({ title, episode }: { title: TitleDetail; episode: TitleEpisode }) {
  const target: Target = { kind: "series", id: title.tvdbId!, season: episode.season, episode: episode.episode };
  const { version } = useTitlePage();
  const viewerUrl = useViewerUrl();
  const data = useSubtitles(viewerUrl(urlOf(target)), version);
  const item = data?.items.find((i) => i.episode === episode.episode);
  if (!data?.configured || !data.ok || !item) return null;
  return (
    <div className="subs-episode">
      <Languages target={target} item={item} data={data} of={`episode ${episode.episode}`} />
    </div>
  );
}

export function EpisodeSubtitles({ title, episode }: { title: TitleDetail; episode: TitleEpisode }) {
  const { levels } = usePortal();
  if (!title.tvdbId || !episode.hasFile || !atLeast(levels, "library", "read")) return null;
  return <Episode title={title} episode={episode} />;
}

function SeasonDown({ title, season }: { title: TitleDetail; season: TitleSeason }) {
  const { version } = useTitlePage();
  const viewerUrl = useViewerUrl();
  const data = useSubtitles(viewerUrl(urlOf({ kind: "series", id: title.tvdbId!, season: season.number })), version);
  if (!data?.configured || data.ok) return null;
  return <p className="title-note">{downText(data)}</p>;
}

/** Said once for the season when subtitles can't be read. */
export function SeasonSubtitles({ title, season }: { title: TitleDetail; season: TitleSeason }) {
  const { levels } = usePortal();
  if (!title.tvdbId || season.episodeFileCount === 0 || !atLeast(levels, "library", "read")) return null;
  return <SeasonDown title={title} season={season} />;
}
