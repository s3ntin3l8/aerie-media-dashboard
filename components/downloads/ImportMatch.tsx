"use client";
// Correcting what a file is: another movie in Radarr, or another series, season and episodes in Sonarr.
import React, { useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import type { Pick } from "@/components/downloads/importPick";
import type { ImportEpisode, ImportTitle } from "@/lib/media/importTypes";
import { RowPlaceholders } from "@/components/Placeholders";

const SEARCH_WAIT_MS = 250;

/** `undefined` while loading, `null` when it couldn't be read. */
function useRead<T>(url: string | null, field: string, wait = 0): T[] | null | undefined {
  const viewerUrl = useViewerUrl();
  const [read, setRead] = useState<{ url: string; data: T[] | null }>();
  useEffect(() => {
    if (!url) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      fetch(viewerUrl(url), { cache: "no-store", signal: ctrl.signal })
        .then(async (res) => (res.ok ? (((await res.json()) as Record<string, T[]>)[field] ?? null) : null))
        .catch(() => null)
        .then((data) => {
          if (!ctrl.signal.aborted) setRead({ url, data });
        });
    }, wait);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [url, field, wait, viewerUrl]);
  return read && read.url === url ? read.data : undefined;
}

const nameOf = (t: ImportTitle) => (t.year ? `${t.title} (${t.year})` : t.title);

function TitleSearch({ serviceId, movie, onPick }: { serviceId: string; movie: boolean; onPick: (title: ImportTitle) => void }) {
  const [query, setQuery] = useState("");
  const q = query.trim();
  const url = q ? `/api/downloads/import/titles?service=${serviceId}&q=${encodeURIComponent(q)}` : null;
  const titles = useRead<ImportTitle>(url, "titles", SEARCH_WAIT_MS);
  const what = movie ? "movie" : "series";
  return (
    <div className="aerie-imp-search">
      <input type="search" aria-label={`Search for the ${what}`} placeholder={`Search your ${movie ? "movies" : "series"}`} value={query} onChange={(e) => setQuery(e.target.value)} />
      {q && titles === undefined && <RowPlaceholders label="Searching…" rows={3} lines={1} />}
      {q && titles === null && <p role="alert">The search didn’t work. Please try again.</p>}
      {q && titles?.length === 0 && <p role="status">No {what} with that title is in the library.</p>}
      {q && titles && titles.length > 0 && (
        <ul>
          {titles.map((t) => (
            <li key={t.tmdbId ?? t.tvdbId}>
              <button type="button" onClick={() => onPick(t)}>{nameOf(t)}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Episodes({ pick, seasons, onChange }: { pick: Pick; seasons: number[]; onChange: (pick: Pick) => void }) {
  const url = pick.season === undefined ? null : `/api/downloads/import/episodes?tvdbId=${pick.title!.tvdbId}&season=${pick.season}`;
  const episodes = useRead<ImportEpisode>(url, "episodes");
  const toggle = (n: number) =>
    onChange({ ...pick, episodes: pick.episodes.includes(n) ? pick.episodes.filter((e) => e !== n) : [...pick.episodes, n] });
  return (
    <>
      <label className="aerie-imp-season">
        Season
        <select
          value={pick.season ?? ""}
          onChange={(e) => onChange({ ...pick, season: e.target.value === "" ? undefined : Number(e.target.value), episodes: [] })}
        >
          <option value="">Choose</option>
          {seasons.map((n) => (
            <option key={n} value={n}>{n === 0 ? "Specials" : `Season ${n}`}</option>
          ))}
        </select>
      </label>
      {url && episodes === undefined && <RowPlaceholders label="Looking for episodes…" rows={3} art={{ w: 22, h: 22, radius: 6 }} lines={1} />}
      {url && episodes === null && <p role="alert">The episodes couldn’t be read.</p>}
      {episodes && (
        <fieldset className="aerie-imp-episodes">
          <legend>Episodes in this file</legend>
          {episodes.map((e) => (
            <label key={e.number}>
              <input type="checkbox" checked={pick.episodes.includes(e.number)} onChange={() => toggle(e.number)} />
              <span>
                {e.number}. {e.title ?? "Episode"}
                {e.hasFile && <small> Already in the library</small>}
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
}

export function ImportMatchEditor({
  serviceId,
  movie,
  pick,
  seasons,
  onChange,
}: {
  serviceId: string;
  movie: boolean;
  pick: Pick;
  /** When the series doesn't say which seasons it has: the download's. */
  seasons: number[];
  onChange: (pick: Pick) => void;
}) {
  const [searching, setSearching] = useState(movie || !pick.title);
  return (
    <div className="aerie-imp-editor">
      {searching ? (
        <TitleSearch
          serviceId={serviceId}
          movie={movie}
          onPick={(title) => {
            const only = title.seasons?.filter((n) => n > 0);
            onChange({ title, season: only?.length === 1 ? only[0] : undefined, episodes: [] });
            if (!movie) setSearching(false);
          }}
        />
      ) : (
        <button type="button" className="btn btn-ghost aerie-imp-other" onClick={() => setSearching(true)}>
          Another series
        </button>
      )}
      {!movie && !searching && pick.title && <Episodes pick={pick} seasons={pick.title.seasons ?? seasons} onChange={onChange} />}
    </div>
  );
}
