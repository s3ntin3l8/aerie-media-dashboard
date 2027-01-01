// What a marked title says, and the marked ones that aren't suggested any more.
import React from "react";
import { TitleLink } from "@/components/title/TitleLink";
import { dayText } from "@/lib/media/leavingTypes";
import { titleKey, type MarkedElsewhere, type Marking } from "@/lib/media/unwatchedTypes";
import { BusyButton } from "@/components/BusyButton";

export const markingText = (m: Marking) => (m.expired ? "Nobody asked to keep it" : `Leaving soon, until ${dayText(m.until)}`);

export function TakeOff({ name, busy, disabled, onClick }: { name: string; busy?: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <BusyButton data-changes className="unw-link unw-off" busy={busy} busyText="Taking off" disabled={disabled} aria-label={`Take off “Leaving soon”: ${name}`} onClick={onClick}>
      Take off
    </BusyButton>
  );
}

export function LeavingMarks({ items, busy, doing, onTakeOff }: { items: MarkedElsewhere[]; busy: boolean; doing?: string | null; onTakeOff: (item: MarkedElsewhere) => void }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="unw-marked">
      <h2 id="unw-marked" className="unw-heading">Also marked as leaving soon</h2>
      <ul className="unw-marked">
        {items.map((t) => (
          <li key={`${t.kind}:${t.externalId}`}>
            <span>
              <TitleLink kind={t.kind} tmdbId={t.tmdbId} tvdbId={t.kind === "series" ? t.externalId : undefined}>{t.title}</TitleLink>
            </span>
            <span className="unw-mark">{markingText(t)}</span>
            <TakeOff name={t.title} busy={doing === titleKey(t)} disabled={busy} onClick={() => onTakeOff(t)} />
          </li>
        ))}
      </ul>
    </section>
  );
}
