"use client";
// ============================================================
// AERIE — what was watched earlier today, and the history behind "Show all"
// ============================================================
import React, { useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { PosterTile } from "@/components/primitives";
import { Unfold } from "@/components/Unfold";
import { HistoryList } from "@/components/streams/HistoryList";
import { neutralArtworkUrl } from "@/lib/sourceAlias";
import type { StreamHistoryItem } from "@/lib/types";
import { RowPlaceholders } from "@/components/Placeholders";

const SHOWN = 6;
const two = (n: number) => String(n).padStart(2, "0");

/** The plays that stopped on the viewer's own calendar day, newest first. */
function today(items: StreamHistoryItem[], now = new Date()): StreamHistoryItem[] {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000;
  return items.filter((h) => (h.stopped ?? 0) >= midnight).slice(0, SHOWN);
}

function Row({ item }: { item: StreamHistoryItem }) {
  const series = item.kind === "episode";
  const title = (series || item.kind === "track") && item.grandparentTitle ? item.grandparentTitle : item.title;
  const what = series
    ? item.parentMediaIndex != null && item.mediaIndex != null ? `S${two(item.parentMediaIndex)}E${two(item.mediaIndex)}` : item.title
    : item.kind === "movie" ? "Movie" : "";
  const art = item.thumb ? neutralArtworkUrl(`/api/artwork?svc=tautulli&ref=${encodeURIComponent(item.thumb)}`) : undefined;
  const until = new Date(item.stopped! * 1000);
  return (
    <li>
      <PosterTile title={title} kind={series ? "series" : item.kind === "track" ? "track" : "movie"} cat="stream" w={44} art={art} />
      <div>
        <strong>{item.user}</strong>
        <p className="aerie-watch-title">
          {title} <span>{what}</span>
        </p>
        <p className="aerie-watch-where">Until {two(until.getHours())}:{two(until.getMinutes())}</p>
      </div>
    </li>
  );
}

export function EarlierToday({ names }: { names: boolean }) {
  // null while loading
  const viewerUrl = useViewerUrl();
  const [items, setItems] = useState<StreamHistoryItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(viewerUrl("/api/history"))
      .then((r) => (r.ok === false ? Promise.reject(new Error(String(r.status))) : r.json()))
      .then(({ history }: { history?: StreamHistoryItem[] }) => !cancelled && setItems(history ?? []))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [viewerUrl]);

  const rows = today(items ?? []);
  return (
    <section className="aerie-watch-earlier" aria-label="Earlier today">
      <div className="aerie-watch-earlier-head">
        <h2>Earlier today</h2>
        <button type="button" className="btn btn-secondary" data-offline-ok aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show less" : "Show all"}
        </button>
      </div>
      {all ? (
        <Unfold>
          <HistoryList isAdmin names={names} />
        </Unfold>
      ) : failed ? (
        <p className="aerie-watch-note">Couldn&apos;t load what was watched.</p>
      ) : items === null ? (
        <RowPlaceholders label="Loading what was watched today…" rows={3} art={{ w: 44, h: 66, radius: 6 }} lines={3} />
      ) : rows.length === 0 ? (
        <p className="aerie-watch-note">Nothing has finished today.</p>
      ) : (
        <ul>
          {rows.map((item) => (
            <Row key={item.id} item={item} />
          ))}
        </ul>
      )}
    </section>
  );
}
