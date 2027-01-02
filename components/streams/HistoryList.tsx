"use client";
import React, { useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import type { StreamHistoryItem } from "@/lib/types";
import { Icon, PosterTile } from "@/components/primitives";
import { Empty } from "@/components/Empty";
import { RowPlaceholders } from "@/components/Placeholders";
import { timeAgo } from "@/lib/timeAgo";
import { neutralArtworkUrl } from "@/lib/sourceAlias";
import { usePagination } from "@/components/hooks/usePagination";

function fmtDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function Pages({ page, totalPages, setPage }: { page: number; totalPages: number; setPage: (p: number) => void }) {
  return (
    <div className="aerie-watch-pages">
      <button type="button" className="btn btn-secondary btn-icon" data-offline-ok aria-label="Newer" onClick={() => setPage(page - 1)} disabled={page === 0}>
        <Icon name="chevron_left" size={18} />
      </button>
      <span>{page + 1} / {totalPages}</span>
      <button type="button" className="btn btn-secondary btn-icon" data-offline-ok aria-label="Older" onClick={() => setPage(page + 1)} disabled={page >= totalPages - 1}>
        <Icon name="chevron_right" size={18} />
      </button>
    </div>
  );
}

const TRANSCODE: Record<string, string> = { "direct play": "Direct play", copy: "Direct stream", transcode: "Transcode" };

function HistoryRow({ item, isAdmin }: { item: StreamHistoryItem; isAdmin: boolean }) {
  const isEpisode = item.kind === "episode";
  const isTrack = item.kind === "track";

  const mainTitle = isEpisode || isTrack ? (item.grandparentTitle || item.title) : item.title;

  let subTitle: string | undefined;
  if (isEpisode) {
    const seNum =
      item.parentMediaIndex != null && item.mediaIndex != null
        ? `S${String(item.parentMediaIndex).padStart(2, "0")}E${String(item.mediaIndex).padStart(2, "0")}`
        : null;
    subTitle = [seNum, item.title].filter(Boolean).join(" · ") || undefined;
  } else if (isTrack) {
    subTitle = item.parentTitle;
  } else {
    subTitle = item.year ? String(item.year) : undefined;
  }

  const posterKind = isEpisode ? "series" : item.kind === "track" ? "track" : "movie";
  const art = item.thumb ? neutralArtworkUrl(`/api/artwork?svc=tautulli&ref=${encodeURIComponent(item.thumb)}`) : undefined;
  const how = [item.transcodeDecision && (TRANSCODE[item.transcodeDecision] ?? item.transcodeDecision), item.platform, fmtDuration(item.duration)];
  const startedIso = new Date(item.started * 1000).toISOString();

  return (
    <li>
      <PosterTile title={mainTitle} kind={posterKind} cat="stream" w={44} art={art} />
      <div>
        {isAdmin && <strong>{item.user}</strong>}
        <p className="aerie-watch-title">
          {mainTitle} <span>{subTitle}</span>
        </p>
        <p className="aerie-watch-where">
          {how.filter(Boolean).join(" · ")} · <span suppressHydrationWarning>{timeAgo(startedIso)}</span>
        </p>
      </div>
    </li>
  );
}

/** `names` → the empty states may name the service behind the list (admins). */
export function HistoryList({ isAdmin, names = false }: { isAdmin: boolean; names?: boolean }) {
  // null until the first answer
  const viewerUrl = useViewerUrl();
  const [items, setItems] = useState<StreamHistoryItem[] | null>(null);
  const [error, setError] = useState(false);
  const { page, totalPages, slice, setPage } = usePagination(items ?? [], 25);

  useEffect(() => {
    let cancelled = false;
    fetch(viewerUrl("/api/history"))
      .then((r) => (r.ok === false ? Promise.reject(new Error(String(r.status))) : r.json()))
      .then(({ history }: { history?: StreamHistoryItem[] }) => { if (!cancelled) setItems(history ?? []); })
      .catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [viewerUrl]);

  if (error) return <Empty icon="error_outline" line="Couldn't load history" sub={names ? "Check that Tautulli is configured and connected." : "Please try again later."} />;
  if (items === null) {
    return <RowPlaceholders label="Loading the history…" art={{ w: 44, h: 66, radius: 6 }} lines={3} />;
  }
  if (items.length === 0) {
    return <Empty art icon="history" line="No streams in the last 7 days" sub={names ? "Completed streams from Tautulli will appear here." : "Finished streams will appear here."} />;
  }
  return (
    <>
      <ul>
        {slice.map((item) => (
          <HistoryRow key={item.id} item={item} isAdmin={isAdmin} />
        ))}
      </ul>
      {totalPages > 1 && <Pages page={page} totalPages={totalPages} setPage={setPage} />}
    </>
  );
}
