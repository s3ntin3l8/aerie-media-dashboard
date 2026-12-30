// How full the disk is: the fullest one, and any others behind "more disks".
// Desktop draws a bar, a phone says it in one sentence.
import React from "react";
import { fmtBytes } from "@/lib/format";
import { DISK_FULL_PCT, diskPct, type Disk } from "@/lib/systemProblems";

const free = (d: Disk) => fmtBytes(d.totalBytes - d.usedBytes);
const sentence = (d: Disk) => `${d.name} is ${diskPct(d)}% full, ${free(d)} is free`;

/** `disks` come the fullest first (lib/data/spaceDisks.ts). */
export function DiskSummary({ disks, phone, forecast }: { disks: Disk[]; phone: boolean; forecast?: React.ReactNode }) {
  const [main, ...others] = disks;
  if (!main) return <p className="space-disk space-disk-line">Disk space can’t be read right now.</p>;
  const pct = diskPct(main);
  return (
    <div className="space-disk">
      {phone ? (
        <p className="space-disk-line">{sentence(main)}</p>
      ) : (
        <div className="space-disk-main">
          <div className="space-disk-top">
            <span>{main.name}</span>
            <strong>{pct}% full</strong>
          </div>
          <div
            className="space-disk-bar"
            data-full={pct >= DISK_FULL_PCT || undefined}
            role="meter"
            aria-label={`${main.name} used`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <span style={{ width: `${Math.min(100, pct)}%` }} />
          </div>
          <p>
            {free(main)} of {fmtBytes(main.totalBytes)} is free
          </p>
        </div>
      )}
      {/* The disk forecast's line (issue #443). */}
      {forecast && <div className="space-forecast">{forecast}</div>}
      {others.length > 0 && (
        <details className="space-disk-others">
          <summary>{others.length === 1 ? "1 more disk" : `${others.length} more disks`}</summary>
          <ul>
            {others.map((d) => (
              <li key={d.name}>{sentence(d)}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
