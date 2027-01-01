"use client";
// ============================================================
// AERIE — "Not watched for long": what nobody has watched for a
// year, to be selected and removed. Nothing is preselected.
// ============================================================
import React, { useState } from "react";
import { Icon } from "@/components/primitives";
import { useRefresh } from "@/components/portal/DataProvider";
import { LeavingMarks, markingText, TakeOff } from "@/components/space/LeavingMarks";
import { RemoveUnwatched } from "@/components/space/RemoveUnwatched";
import { useMarking } from "@/components/space/useMarking";
import { useUnwatched } from "@/components/space/useUnwatched";
import { TitleLink } from "@/components/title/TitleLink";
import { Cover } from "@/components/views/discover/Cover";
import { spaceText, titlesText } from "@/lib/media/spaceTypes";
import {
  leftOutText,
  monthText,
  NO_SUGGESTIONS_TEXT,
  titleKey,
  UNCHECKED_TEXT,
  unknownText,
  watchedLine,
  type UnwatchedTitle,
} from "@/lib/media/unwatchedTypes";
import { QUIET_MONTHS } from "@/lib/media/watchTypes";
import { BusyButton } from "@/components/BusyButton";
import "@/styles/discover.css"; // the cover
import "@/styles/space-unwatched.css";
import { RowPlaceholders, SMALL_COVER } from "@/components/Placeholders";

function emptyText(since: string): string {
  const limit = new Date();
  limit.setUTCMonth(limit.getUTCMonth() - QUIET_MONTHS);
  return Date.parse(since) >= limit.getTime()
    ? "Nothing is suggested yet: the viewing history doesn’t go back 12 months."
    : "Everything here has been watched in the last 12 months, or is new.";
}

export function UnwatchedTab() {
  const [selected, setSelected] = useState<ReadonlyMap<string, UnwatchedTitle>>(new Map());
  const [removing, setRemoving] = useState<UnwatchedTitle[] | null>(null);
  const refresh = useRefresh();
  // What left the list leaves the selection.
  const keep = (items: UnwatchedTitle[]) =>
    setSelected((was) => new Map(items.filter((t) => was.has(titleKey(t))).map((t) => [titleKey(t), t])));
  const { data, items, failed, busy, more, reload } = useUnwatched(keep);

  const marking = useMarking((marked) => {
    setSelected((was) => new Map([...was].filter(([key]) => !marked.has(key))));
    reload();
  });

  const toggle = (t: UnwatchedTitle) =>
    setSelected((was) => {
      const next = new Map(was);
      if (!next.delete(titleKey(t))) next.set(titleKey(t), t);
      return next;
    });
  const chosen = items.filter((t) => selected.has(titleKey(t)));
  const size = chosen.reduce((n, t) => n + t.sizeBytes, 0);

  const sent = (removed: ReadonlySet<string>) => {
    setSelected((was) => new Map([...was].filter(([key]) => !removed.has(key))));
    reload();
    refresh();
  };

  let list: React.ReactNode;
  if (!data) {
    list = failed ? (
      <p className="unw-note" role="alert">
        These titles can’t be read right now.{" "}
        <button type="button" className="unw-link" data-offline-ok onClick={reload}>Try again</button>
      </p>
    ) : (
      <RowPlaceholders label="Looking for what nobody watches…" art={SMALL_COVER} tail={{ w: 72, h: 18, radius: 6 }} />
    );
  } else {
    const left = data.total - items.length;
    const out = leftOutText(data.leftOut);
    list = (
      <>
      <p className="space-keeps">
        Movies, and series that have ended, that nobody has watched for 12 months. Removing a title deletes its files.
      </p>
      {!data.history.known && <p className="unw-note" role="status">{NO_SUGGESTIONS_TEXT[data.history.why]}</p>}
      {data.unchecked.map((what) => (
        <p key={what} className="unw-note" role="status">{UNCHECKED_TEXT[what]}</p>
      ))}
      {data.history.known && items.length === 0 && data.unchecked.length === 0 && (
        <p className="unw-note">{data.empty ? "There are no movies or series to look at yet." : emptyText(data.history.since)}</p>
      )}
      {items.length > 0 && (
        <p className="unw-total">
          {titlesText(data.total)}, {spaceText(data.totalBytes)}
        </p>
      )}
      {items.length > 0 && (
        <ul className="unw">
          {items.map((t) => (
            <li key={titleKey(t)} data-picked={selected.has(titleKey(t)) || undefined}>
              <label className="unw-pick">
                <input type="checkbox" checked={selected.has(titleKey(t))} onChange={() => toggle(t)} aria-label={`Select ${t.title}`} />
              </label>
              <Cover art={t.poster} kind={t.kind} />
              <div className="unw-title">
                <h2>
                  <TitleLink kind={t.kind} tmdbId={t.tmdbId} tvdbId={t.kind === "series" ? t.externalId : undefined}>{t.title}</TitleLink>
                </h2>
                <p>{[t.kind === "movie" ? "Movie" : "Series", t.year].filter(Boolean).join(", ")}</p>
              </div>
              <div className="unw-when">
                <p>{watchedLine(t)}</p>
                <p>Here since {monthText(t.added)}</p>
                {t.askedBy && <p>Asked for by {t.askedBy}</p>}
                {t.leaving && (
                  <p className="unw-mark">
                    {markingText(t.leaving)} <TakeOff name={t.title} busy={marking.doing === titleKey(t)} disabled={marking.busy} onClick={() => marking.unmark(t)} />
                  </p>
                )}
              </div>
              <strong>{spaceText(t.sizeBytes)}</strong>
            </li>
          ))}
        </ul>
      )}
      {failed && <p className="unw-note" role="alert">More couldn’t be read right now.</p>}
      {left > 0 && (
        <BusyButton className="unw-link" data-offline-ok busy={busy} busyText="Reading" onClick={more}>
          Show more
        </BusyButton>
      )}
      {out && <p className="unw-note">{out}</p>}
      {data.unknown > 0 && <p className="unw-note">{unknownText(data.unknown)}</p>}
      <LeavingMarks items={data.marked ?? []} busy={marking.busy} doing={marking.doing} onTakeOff={marking.unmark} />
      {marking.notes.length > 0 && (
        <div className="unw-notes" role="status">
          {marking.notes.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}
      {items.length > 0 && (
        <div className="unw-bar">
          <p role="status">{chosen.length ? `${chosen.length} selected, ${spaceText(size)}` : "Nothing selected"}</p>
          <div className="unw-actions">
          <BusyButton className="btn btn-secondary" data-changes busy={marking.doing === "mark"} busyText="Marking" disabled={!chosen.length || marking.busy} onClick={() => marking.mark(chosen)}>
            Mark as leaving soon
          </BusyButton>
          <button type="button" className="btn remove-go" data-changes disabled={!chosen.length || marking.busy} onClick={() => setRemoving(chosen)}>
            <span aria-hidden="true">
              <Icon name="delete" size={18} />
            </span>
            Remove
          </button>
          </div>
        </div>
      )}
      </>
    );
  }

  // The dialog keeps its place whatever the list shows, so that its results stay.
  return (
    <>
      {list}
      {removing && <RemoveUnwatched titles={removing} onClose={() => setRemoving(null)} onSent={sent} />}
    </>
  );
}
