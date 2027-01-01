"use client";
// ============================================================
// AERIE — the last day and week, below "Earlier today"
// Plays per hour, and who watched most. Needs `streams` read; the server
// sends the figures to nobody else (lib/data/scrub.ts).
// ============================================================
import React, { useState, useSyncExternalStore } from "react";
import { Avatar } from "@/components/primitives";
import { useSnapshot, useSnapshotTime } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { atLeast, NO_LEVELS } from "@/lib/auth/sections";
import type { TopStats } from "@/lib/types";

const HOUR = 3_600_000;
const PEOPLE = 5;
const plays = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "play" : "plays"}`;
const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const never = () => () => {};

/** One sentence for the 24 bars. The buckets are oldest first; of equal hours the latest is named. */
function sentence(hours: number[], total: number): string {
  if (total === 0) return "No plays in the last 24 hours.";
  const most = Math.max(...hours);
  const ago = hours.length - 1 - hours.lastIndexOf(most);
  const when = ago === 0 ? "the last hour" : ago === 1 ? "1 hour ago" : `${ago} hours ago`;
  return `${plays(total)} in the last 24 hours. The busiest hour was ${when}, with ${plays(most)}.`;
}

function Day({ hours }: { hours: number[] }) {
  const now = useSnapshotTime();
  // Clock times are the viewer's own, so the server's render carries none.
  const mounted = useSyncExternalStore(never, () => true, () => false);
  // A tapped bar, for screens without a pointer to hover with.
  const [picked, setPicked] = useState<number | null>(null);
  const total = hours.reduce((a, b) => a + b, 0);
  const most = Math.max(1, ...hours);
  const label = (i: number) => {
    const end = now - (hours.length - 1 - i) * HOUR;
    return `${clock(end - HOUR)} to ${clock(end)}: ${plays(hours[i])}`;
  };
  return (
    <section className="aerie-watch-day" aria-label="Last 24 hours">
      <h2>Last 24 hours</h2>
      <p className="aerie-watch-sum" aria-hidden="true">{mounted && picked !== null && picked < hours.length ? label(picked) : plays(total)}</p>
      <p className="sr-only">{sentence(hours, total)}</p>
      <div className="aerie-watch-bars" aria-hidden="true">
        {hours.map((n, i) => (
          <div key={i} title={mounted ? label(i) : undefined} data-picked={picked === i || undefined} onClick={() => setPicked(picked === i ? null : i)}>
            <span style={{ height: `${(n / most) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="aerie-watch-axis" aria-hidden="true">
        <span>24 hours ago</span>
        <span>12 hours ago</span>
        <span>Now</span>
      </div>
    </section>
  );
}

function Week({ users }: { users: TopStats["users"] }) {
  const shown = users.slice(0, PEOPLE);
  const most = Math.max(1, ...shown.map((u) => u.plays));
  return (
    <section className="aerie-watch-week" aria-label="This week">
      <h2>This week</h2>
      <p className="aerie-watch-sum">Who watched most</p>
      <ul>
        {shown.map((u, i) => {
          const name = u.name.split("@")[0]; // never someone's e-mail address
          return (
            <li key={`${i}:${u.name}`}>
              <Avatar name={name} src={u.avatar} size={28} />
              <strong>{name}</strong>
              <span className="aerie-watch-share" aria-hidden="true">
                <span style={{ width: `${(u.plays / most) * 100}%` }} />
              </span>
              <span className="aerie-watch-count">{plays(u.plays)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** `names` → who watched is shown too, by the same rule as in "Earlier today". */
export function WatchStats({ names }: { names: boolean }) {
  const plays24h = useSnapshot((s) => s.plays24h) ?? [];
  const topStats = useSnapshot((s) => s.topStats);
  const { levels = NO_LEVELS } = usePortal();
  if (!atLeast(levels, "streams", "read")) return null;
  const users = names ? (topStats?.users ?? []) : [];
  if (plays24h.length === 0 && users.length === 0) return null;
  return (
    <div className="aerie-watch-stats">
      {plays24h.length > 0 && <Day hours={plays24h} />}
      {users.length > 0 && <Week users={users} />}
    </div>
  );
}
