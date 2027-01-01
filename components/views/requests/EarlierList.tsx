"use client";
// The settled requests, one's own or everyone's (styles/my-requests.css).
import React from "react";
import { Cover } from "@/components/views/discover/Cover";
import { TitleLink } from "@/components/title/TitleLink";
import type { Earlier } from "@/components/views/requests/useEarlier";
import { askedOn, EARLIER_STATE_TEXT, type EarlierRequest } from "@/lib/media/earlierTypes";
import { requestKindText } from "@/lib/media/requestStatusTypes";
import { BusyButton } from "@/components/BusyButton";
import { COVER, RowPlaceholders } from "@/components/Placeholders";

export interface EarlierListProps {
  earlier: Earlier;
  /** What a row's end holds, for those who can do something about a request. */
  action?: (r: EarlierRequest) => React.ReactNode;
}

function EarlierRow({ request: r, action }: { request: EarlierRequest; action?: EarlierListProps["action"] }) {
  const on = askedOn(r.askedAt);
  const asked = r.askedBy ? `Asked by ${r.askedBy}${on ? ` on ${on}` : ""}.` : on && `You asked on ${on}.`;
  return (
    <li className="myreq-row earlier-row" data-request={r.id} data-state={r.state}>
      <Cover art={r.art} kind={r.kind} />
      <div className="myreq-body">
        <h3>
          <TitleLink kind={r.kind} tmdbId={r.tmdbId} tvdbId={r.tvdbId}>{r.title}</TitleLink> <span>{requestKindText(r)}</span>
        </h3>
        <p className="earlier-end">{EARLIER_STATE_TEXT[r.state]}</p>
        {r.reason && <p>“{r.reason}”</p>}
        {asked && <p>{asked}</p>}
        {r.decidedBy && (
          <p>
            {r.state === "declined" ? "Declined" : "Approved"} by {r.decidedBy}.
          </p>
        )}
      </div>
      {action && <div className="myreq-actions">{action(r)}</div>}
    </li>
  );
}

export function EarlierList({ earlier, action }: EarlierListProps) {
  const { data, busy, failed, more } = earlier;
  if (!data) return <RowPlaceholders label="Reading the earlier requests…" art={COVER} lines={3} />;
  return (
    <>
      {!data.ok && <p className="myreq-note">The earlier requests can’t be read right now.</p>}
      {data.items.length > 0 && (
        <ul>
          {data.items.map((r) => (
            <EarlierRow key={r.id} request={r} action={action} />
          ))}
        </ul>
      )}
      {failed && <p className="myreq-note">No more could be read. Please try again.</p>}
      {data.next !== undefined && (
        <BusyButton className="btn btn-secondary earlier-more" busy={busy} busyText="Reading" onClick={more}>
          Show more
        </BusyButton>
      )}
    </>
  );
}
