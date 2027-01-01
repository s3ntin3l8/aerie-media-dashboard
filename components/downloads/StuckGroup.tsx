"use client";
// Several stuck episodes of one series as one card, with the single cards on request.
import React, { useState } from "react";
import { Icon, PosterTile } from "@/components/primitives";
import { TitleLink } from "@/components/title/TitleLink";
import { isMovie } from "@/components/downloads/text";
import type { DownloadItem } from "@/lib/media/downloadTypes";
import { BusyButton } from "@/components/BusyButton";

export interface Group {
  key: string;
  items: DownloadItem[];
}

const groupKey = (i: DownloadItem) => (!isMovie(i.serviceId) && i.importable ? `${i.serviceId}:${i.tvdbId ?? i.title}` : null);

/** The stuck downloads in order, those of one series that can be imported together where the first was. */
export function groupStuck(items: DownloadItem[]): (DownloadItem | Group)[] {
  const groups = new Map<string, DownloadItem[]>();
  for (const i of items) {
    const key = groupKey(i);
    if (key) groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  return items.flatMap((i): (DownloadItem | Group)[] => {
    const key = groupKey(i);
    const members = key ? groups.get(key)! : [];
    if (members.length < 2) return [i];
    if (members[0] !== i) return [];
    const sorted = [...members].sort((a, b) => (a.subtitle ?? "").localeCompare(b.subtitle ?? "", undefined, { numeric: true }));
    return [{ key: key!, items: sorted }];
  });
}

export function StuckGroup({
  items,
  busy,
  disabled,
  importing,
  onImportAll,
  card,
}: {
  items: DownloadItem[];
  busy?: boolean;
  disabled?: boolean;
  /** "Import all" of this group is running. */
  importing?: boolean;
  /** Only with `downloads` write. */
  onImportAll?: () => void;
  card: (item: DownloadItem) => React.ReactNode;
}) {
  const [apart, setApart] = useState(false);
  const [first] = items;
  const episodes = items.reduce((n, i) => n + i.queueIds.length, 0);
  return (
    <>
      <li className="aerie-dl-stuck" aria-busy={busy || undefined}>
        <PosterTile art={first.art} kind="series" w={56} />
        <div className="aerie-dl-text">
          <h3>
            <span className="aerie-dl-warn" aria-hidden="true"><Icon name="warning" size={18} /></span>
            <TitleLink kind="series" tmdbId={first.tmdbId} tvdbId={first.tvdbId}>{first.title}</TitleLink>
            <span>, {episodes} episodes are stuck</span>
          </h3>
          <p>They’re downloaded, but they haven’t been added yet.</p>
          <div className="aerie-dl-actions">
            {onImportAll && (
              <BusyButton className="btn btn-primary" busy={importing} busyText="Importing" disabled={disabled} onClick={onImportAll}>
                Import all
              </BusyButton>
            )}
            <button type="button" className="btn btn-secondary" aria-expanded={apart} onClick={() => setApart(!apart)}>
              {apart ? "Show as one" : "Show one by one"}
            </button>
          </div>
        </div>
      </li>
      {apart && items.map(card)}
    </>
  );
}
