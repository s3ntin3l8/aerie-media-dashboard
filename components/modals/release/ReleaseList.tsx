"use client";
// The releases: a table on a desktop, a card each on a phone.
import React from "react";
import { Icon } from "@/components/primitives";
import { fmtBytes } from "@/lib/format";
import { ageText, plainRelease, scoreText, type Sort, type SortKey } from "@/lib/media/releaseText";
import type { Release } from "@/lib/media/releaseTypes";
import { BusyButton } from "@/components/BusyButton";

export interface RowProps {
  /** The release that is asked about or being grabbed. */
  asking: number | null;
  grabbing: number | null;
  onGrab: (r: Release) => void;
  onAsk: (index: number | null) => void;
  onConfirm: (r: Release) => void;
}

function Reasons({ release }: { release: Release }) {
  if (!release.rejected) return null;
  const [first, ...rest] = release.rejections;
  return (
    <div className="releases-why">
      <p>
        <Icon name="warning" size={15} /> {first ?? "Rejected, without a reason."}
      </p>
      {rest.length > 0 && (
        <details>
          <summary>{rest.length === 1 ? "1 more reason" : `${rest.length} more reasons`}</summary>
          <ul>
            {rest.map((reason, i) => (
              <li key={i}>{reason}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Action({ release, asking, grabbing, onGrab, onAsk, onConfirm }: RowProps & { release: Release }) {
  const busy = grabbing !== null;
  const name = `${plainRelease(release)}: ${release.title}`;
  if (asking === release.index) {
    return (
      <div className="releases-confirm" role="group" aria-label="Take a rejected release">
        <p>Take it although it was rejected?</p>
        <div>
          <BusyButton className="btn btn-primary" data-changes busy={grabbing === release.index} busyText="Sending" disabled={busy} autoFocus onClick={() => onConfirm(release)}>
            Yes, take it
          </BusyButton>
          <button type="button" className="btn btn-secondary" data-offline-ok disabled={busy} onClick={() => onAsk(null)}>
            Keep looking
          </button>
        </div>
      </div>
    );
  }
  return release.rejected ? (
    <button type="button" className="btn btn-secondary releases-grab" data-changes disabled={busy} aria-label={`Take it anyway, ${name}`} onClick={() => onAsk(release.index)}>
      Take it anyway
    </button>
  ) : (
    <BusyButton className="btn btn-tonal releases-grab" data-changes busy={grabbing === release.index} busyText="Sending" disabled={busy} aria-label={`Grab ${name}`} onClick={() => onGrab(release)}>
      <Icon name="download" size={16} /> Grab
    </BusyButton>
  );
}

const seeders = (r: Release) => (r.protocol === "usenet" ? "Usenet" : (r.seeders ?? "—"));

function SortHeader({ label, column, sort, onSort }: { label: string; column: SortKey; sort: Sort | null; onSort: (key: SortKey) => void }) {
  const on = sort?.key === column;
  return (
    <th scope="col" className="releases-number" aria-sort={on ? (sort.up ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={() => onSort(column)}>
        {label}
        {on && <Icon name={sort.up ? "arrow_upward" : "arrow_downward"} size={14} />}
      </button>
    </th>
  );
}

export function ReleaseTable({ releases, sort, onSort, ...row }: RowProps & { releases: Release[]; sort: Sort | null; onSort: (key: SortKey) => void }) {
  return (
    <table className="releases-table">
      <thead>
        <tr>
          <th scope="col">Release</th>
          <SortHeader label="Age" column="age" sort={sort} onSort={onSort} />
          <SortHeader label="Score" column="score" sort={sort} onSort={onSort} />
          <SortHeader label="Size" column="size" sort={sort} onSort={onSort} />
          <SortHeader label="Seeders" column="seeders" sort={sort} onSort={onSort} />
          <th scope="col">
            <span className="releases-hidden">Action</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {releases.map((r) => (
          <tr key={r.index} data-rejected={r.rejected || undefined}>
            <td>
              <strong>{plainRelease(r)}</strong>
              <span className="releases-name">{r.title}</span>
              <Reasons release={r} />
            </td>
            <td className="releases-number">
              {ageText(r.ageMinutes)}
              <span className="releases-indexer">{r.indexer}</span>
            </td>
            <td className="releases-number" data-good={r.customFormatScore > 0 || undefined}>{scoreText(r.customFormatScore)}</td>
            <td className="releases-number">{fmtBytes(r.size)}</td>
            <td className="releases-number">{seeders(r)}</td>
            <td className="releases-action">
              <Action release={r} {...row} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ReleaseCards({ releases, ...row }: RowProps & { releases: Release[] }) {
  return (
    <ul className="releases-cards">
      {releases.map((r) => (
        <li key={r.index} data-rejected={r.rejected || undefined}>
          <strong>{plainRelease(r)}</strong>
          <span className="releases-name">{r.title}</span>
          <span className="releases-indexer">
            {r.indexer}, {ageText(r.ageMinutes)}
          </span>
          <dl>
            <div>
              <dt>Score</dt>
              <dd data-good={r.customFormatScore > 0 || undefined}>{scoreText(r.customFormatScore)}</dd>
            </div>
            <div>
              <dt>Size</dt>
              <dd>{fmtBytes(r.size)}</dd>
            </div>
            <div>
              <dt>Seeders</dt>
              <dd>{seeders(r)}</dd>
            </div>
          </dl>
          <Reasons release={r} />
          <Action release={r} {...row} />
        </li>
      ))}
    </ul>
  );
}
