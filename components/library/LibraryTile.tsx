"use client";
// One title in the grid: its poster, its name and one state in words.
import React from "react";
import Link from "next/link";
import { Icon, PosterTile } from "@/components/primitives";
import { isPlainClick, rememberTitle } from "@/components/portal/useOpenApp";
import { downloadState, libraryState } from "@/components/library/text";
import { rememberKnown } from "@/components/title/known";
import type { DownloadItem } from "@/lib/media/downloadTypes";
import type { LibraryEntry } from "@/lib/media/libraryTypes";
import { titleHref } from "@/lib/media/titleHref";

export interface TileSelect {
  checked: boolean;
  /** `range`: with the shift key held. */
  onToggle: (range: boolean) => void;
}

export function LibraryTile({ entry, downloads = [], phone, select }: { entry: LibraryEntry; downloads?: DownloadItem[]; phone: boolean; select?: TileSelect }) {
  const state = downloadState(downloads, phone) ?? libraryState(entry, phone);
  const facts = [entry.kind === "series" ? "Series" : "Movie", entry.year].filter(Boolean).join(", ");
  const inside = (
    <>
      {/* The name is written below, so the picture says nothing of its own. */}
      <span className="aerie-lib-poster" aria-hidden="true">
        <PosterTile title={entry.title} kind={entry.kind} art={entry.poster} w={120} rounded={10} fluid />
      </span>
      <span className="aerie-lib-name" title={entry.title}>{entry.title}</span>
      {!phone && <span className="aerie-lib-facts">{facts}</span>}
      <span className={`aerie-lib-state aerie-lib-state--${state.tone}`}>
        {state.icon && (
          <span aria-hidden="true">
            <Icon name={state.icon} size={15} />
          </span>
        )}
        {state.text}
      </span>
    </>
  );
  if (select) {
    return (
      <button type="button" role="checkbox" aria-checked={select.checked} className="aerie-lib-tile aerie-lib-pick" onClick={(e) => select.onToggle(e.shiftKey)}>
        {inside}
        <span className="aerie-lib-check" aria-hidden="true">
          {select.checked && <Icon name="check" size={18} />}
        </span>
      </button>
    );
  }
  return (
    <Link
      href={titleHref(entry) ?? "/library"}
      className="aerie-lib-tile"
      prefetch={false}
      onClick={(e) => {
        const path = titleHref(entry);
        if (!path || !isPlainClick(e)) return;
        rememberTitle(path);
        rememberKnown(path, { name: entry.title, poster: entry.poster });
      }}
    >
      {inside}
    </Link>
  );
}
