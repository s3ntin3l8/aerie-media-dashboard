"use client";
// ============================================================
// AERIE — one download: a stuck card, or a row on its way
// (a card with the poster on the left on a phone).
// `actions` and `menu` are the places for what acts on a download:
// `actions` in the row or card, `menu` in the phone row's corner.
// ============================================================
import React from "react";
import { Icon, PosterTile, ProgressBar } from "@/components/primitives";
import { TitleLink } from "@/components/title/TitleLink";
import { isMovie, plainProblem, progressText, shortQuality } from "@/components/downloads/text";
import type { DownloadItem } from "@/lib/media/downloadTypes";

export interface DownloadSlots {
  actions?: React.ReactNode;
  /** phone only */
  menu?: React.ReactNode;
  /** something is being done to it */
  busy?: boolean;
}

const poster = (item: DownloadItem, w: number) => (
  <PosterTile art={item.art} kind={isMovie(item.serviceId) ? "movie" : "series"} w={w} />
);

const name = (item: DownloadItem) => (
  <TitleLink kind={isMovie(item.serviceId) ? "movie" : "series"} tmdbId={item.tmdbId} tvdbId={item.tvdbId} art={item.art}>
    {item.title}
  </TitleLink>
);

/** Release name, client and indexer, on demand. */
function Details({ item }: { item: DownloadItem }) {
  const rows = [
    ["Release", item.release],
    ["Client", item.clientName],
    ["Indexer", item.indexer],
  ].filter(([, value]) => value);
  if (rows.length === 0) return null;
  return (
    <details className="aerie-dl-more">
      <summary>Details</summary>
      <dl>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

export function StuckCard({ item, phone, actions, menu, busy }: { item: DownloadItem; phone: boolean } & DownloadSlots) {
  return (
    <li className="aerie-dl-stuck" aria-busy={busy || undefined}>
      {poster(item, 56)}
      <div className="aerie-dl-text">
        <h3>
          <span className="aerie-dl-warn" aria-hidden="true"><Icon name="warning" size={18} /></span>
          {name(item)}
          {item.subtitle && <span> {item.subtitle}</span>}
        </h3>
        <p>{plainProblem(item)}</p>
        {item.problem && (
          <details className="aerie-dl-more">
            <summary>What it says</summary>
            <p>{item.problem}</p>
          </details>
        )}
        <Details item={item} />
        {actions && <div className="aerie-dl-actions">{actions}</div>}
      </div>
      {phone && menu && <div className="aerie-dl-menu">{menu}</div>}
    </li>
  );
}

export function DownloadRow({ item, phone, actions, menu, busy }: { item: DownloadItem; phone: boolean } & DownloadSlots) {
  const quality = item.quality && (phone ? shortQuality(item.quality) : item.quality);
  return (
    <li className="aerie-dl-row" data-state={item.state} aria-busy={busy || undefined}>
      <div className="aerie-dl-title">
        {poster(item, phone ? 64 : 48)}
        <div className="aerie-dl-text">
          <h3>
            {name(item)}
            {item.subtitle && <span> {item.subtitle}</span>}
          </h3>
          <Details item={item} />
        </div>
      </div>
      {/* Empty on a desktop it still holds its column. */}
      {(quality || !phone) && <p className="aerie-dl-quality">{quality}</p>}
      <div className="aerie-dl-progress">
        <div role="progressbar" aria-label={`${item.title} progress`} aria-valuenow={item.pct} aria-valuemin={0} aria-valuemax={100}>
          <ProgressBar pct={item.pct} color={item.state === "downloading" || item.state === "importing" ? "var(--primary)" : "var(--on-surface-variant)"} h={6} />
        </div>
        <p>
          <span>{item.pct}%</span>
          <span data-eta={item.state === "downloading" || undefined}>{progressText(item)}</span>
        </p>
      </div>
      {actions && <div className="aerie-dl-actions">{actions}</div>}
      {phone && menu && <div className="aerie-dl-menu">{menu}</div>}
    </li>
  );
}
