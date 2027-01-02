"use client";
// The file, what happened to it, and the record's details, for everyone who may
// read the library. What a person may not get the server leaves out
// (lib/media/titleViewer.ts), so its row or section doesn't appear: the release
// name and quality profile need `library` write, "What happened" is for admins. A section without rows isn't shown either, except
// "File" for `library` write, which holds the monitoring switch.
import React from "react";
import Link from "next/link";
import { TitleMonitoring } from "@/components/title/MonitoringControls";
import { fmtBytes } from "@/lib/format";
import { genreHref, genresOf } from "@/lib/media/genres";
import { dateText, eventText, sharpness, whenText } from "@/lib/media/titleText";
import type { TitleDetail } from "@/lib/media/titleTypes";

type Row = [label: string, value: React.ReactNode];

function Rows({ rows }: { rows: Row[] }) {
  return (
    <dl className="title-rows">
      {rows.flatMap(([label, value]) =>
        value
          ? [
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>,
            ]
          : [],
      )}
    </dl>
  );
}

function fileRows(t: TitleDetail): Row[] {
  const { library } = t;
  if (!library) return [];
  const file = library.file;
  const picture = [sharpness(file?.resolution), file?.dynamicRange].filter(Boolean).join(" ");
  return [
    ["Downloading", library.download ? [library.download.quality, library.download.sizeBytes ? fmtBytes(library.download.sizeBytes) : undefined].filter(Boolean).join(", ") : undefined],
    ["Quality", file?.quality],
    ["Picture", picture || undefined],
    ["Size", library.sizeBytes ? fmtBytes(library.sizeBytes) : undefined],
    ["Sound", file?.sound],
    ["Languages", file?.audioLanguages.join(", ") || undefined],
    ["Subtitles", file?.subtitles.join(", ") || undefined],
    ["Quality profile", library.qualityProfile],
    ["Release", file?.release],
  ];
}

/** Each genre leads to the library narrowed to it. */
function genreLinks(names: string[]): React.ReactNode {
  const genres = genresOf(names);
  if (genres.length === 0) return undefined;
  return (
    <span className="title-genres">
      {genres.map((g) => (
        <Link key={g.key} href={genreHref(g.key)}>
          {g.name}
        </Link>
      ))}
    </span>
  );
}

function detailRows(t: TitleDetail): Row[] {
  const { releaseDates: d, request } = t;
  return [
    ["Requested by", request ? [request.requestedBy, dateText(request.requestedAt)].filter(Boolean).join(", ") || undefined : undefined],
    ["In cinemas", dateText(d.inCinemas)],
    ["Digital release", dateText(d.digital)],
    ["Disc release", dateText(d.physical)],
    ["First aired", dateText(d.firstAired)],
    ["Next episode", dateText(d.nextAiring)],
    ["Studio", t.studio],
    ["Network", t.network],
    ["Genres", genreLinks(t.genres)],
    [
      "Collection",
      t.collection && (
        <span className="title-genres">
          <Link href={`/library/collection/${t.collection.tmdbId}`}>{t.collection.name}</Link>
        </span>
      ),
    ],
  ];
}

export function TitleInfo({ title, manages }: { title: TitleDetail; manages: boolean }) {
  const file = fileRows(title);
  // With `library` write the monitoring switch sits here too, rows or not.
  const hasFile = file.some(([, value]) => value) || (manages && title.library != null);
  const details = detailRows(title);
  const hasDetails = details.some(([, value]) => value);
  return (
    <>
      {hasFile && (
        <section className="title-section" aria-labelledby="title-file">
          <h2 id="title-file">File</h2>
          <Rows rows={file} />
          <TitleMonitoring title={title} />
        </section>
      )}
      {(hasDetails || title.history.length > 0) && (
        <div className="title-columns">
          {title.history.length > 0 && (
            <section className="title-section" aria-labelledby="title-history">
              <h2 id="title-history">What happened</h2>
              <ul className="title-history">
                {title.history.map((e) => (
                  <li key={e.id} data-event={e.event}>
                    <div>
                      <strong>{[eventText(e.event), e.episode].filter(Boolean).join(", ")}</strong>
                      <span>{[e.quality, e.indexer].filter(Boolean).join(" from ")}</span>
                      {e.release && <span>{e.release}</span>}
                    </div>
                    <time dateTime={e.when}>{whenText(e.when)}</time>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {hasDetails && (
            <section className="title-section" aria-labelledby="title-details">
              <h2 id="title-details">Details</h2>
              <Rows rows={details} />
            </section>
          )}
        </div>
      )}
    </>
  );
}
