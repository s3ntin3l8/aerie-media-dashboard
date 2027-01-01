"use client";
// One person's titles, largest first, each with "Find smaller ones".
import React, { useState } from "react";
import Link from "next/link";
import { Cover } from "@/components/views/discover/Cover";
import { TitleLink } from "@/components/title/TitleLink";
import { findHref, type FindTarget } from "@/components/space/findLink";
import { usePeopleSpace } from "@/components/space/usePeopleSpace";
import { kindText, spaceText, watchedText, type SpaceTitle } from "@/lib/media/spaceTypes";
import { PILL, RowPlaceholders } from "@/components/Placeholders";
import "@/styles/discover.css"; // the cover

const FIRST = 3;
const MORE = 100;

function targetOf(t: SpaceTitle): FindTarget | null {
  if (t.kind === "movie") return t.tmdbId ? { kind: "movie", tmdbId: t.tmdbId } : null;
  return t.tvdbId && t.largestSeason !== undefined ? { kind: "series", tvdbId: t.tvdbId, season: t.largestSeason } : null;
}

export function PeopleTitles({ person }: { person: string }) {
  const { data, failed } = usePeopleSpace(true, person);
  const [shown, setShown] = useState(FIRST);
  // Read once when the list arrives, so that its lines agree with each other.
  const [now] = useState(() => Date.now());

  if (failed) return <p className="people-note">These titles can’t be read right now.</p>;
  if (!data?.titles) return <RowPlaceholders label="Reading their titles…" rows={FIRST} art={{ w: 44, h: 66, radius: 6 }} tail={PILL} />;
  if (data.titles.length === 0) return <p className="people-note">No titles.</p>;

  const left = data.titles.length - shown;
  return (
    <>
      <ul className="people-titles">
        {data.titles.slice(0, shown).map((t) => {
          const watched = watchedText(t, data.history, now);
          const target = targetOf(t);
          return (
            <li key={`${t.kind}:${t.tmdbId}:${t.tvdbId}`}>
              <Cover art={t.poster} kind={t.kind} />
              <div className="people-title">
                <h2>
                  <TitleLink kind={t.kind} tmdbId={t.tmdbId} tvdbId={t.tvdbId} art={t.poster}>{t.title}</TitleLink>
                </h2>
                <p>{kindText(t)}</p>
              </div>
              {watched && <p className="people-watched">{watched}</p>}
              <strong>{spaceText(t.sizeBytes)}</strong>
              {target && (
                <Link className="btn btn-secondary" href={findHref(target)} aria-label={`Find smaller ones for ${t.title}`}>
                  Find smaller ones
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      {left > 0 && (
        <button type="button" className="people-more" data-offline-ok onClick={() => setShown(shown + MORE)}>
          Show {Math.min(left, MORE)} more
        </button>
      )}
    </>
  );
}
