"use client";
import React from "react";
import { Avatar, Icon } from "@/components/primitives";
import { Cover } from "@/components/views/discover/Cover";
import { TitleLink } from "@/components/title/TitleLink";
import { requestKindText } from "@/lib/media/requestStatusTypes";
import { aboutSize, askedAgo, freeText, quotaText, sizeBasis, type WaitingRequest } from "@/lib/requests/waitingTypes";
import { BusyButton } from "@/components/BusyButton";

export interface WaitingActions {
  /** `approvals` write; without it there are no buttons. */
  write: boolean;
  busy: string | null;
  /** which button of the busy request was pressed */
  doing?: "approve" | "decline" | null;
  onApprove: (r: WaitingRequest) => void;
  onDecline: (r: WaitingRequest) => void;
}

export function WaitingButtons({ request: r, write, busy, doing, onApprove, onDecline }: WaitingActions & { request: WaitingRequest }) {
  if (!write) return null;
  return (
    <div className="inbox-actions">
      <BusyButton className="btn btn-primary" aria-label={`Approve ${r.title}`} busy={busy === r.id && doing === "approve"} busyText="Approving" disabled={busy != null} onClick={() => onApprove(r)}>
        <Icon name="check" size={16} /> Approve
      </BusyButton>
      <BusyButton className="btn btn-secondary" aria-label={`Decline ${r.title}`} busy={busy === r.id && doing === "decline"} busyText="Declining" disabled={busy != null} onClick={() => onDecline(r)}>
        Decline
      </BusyButton>
    </div>
  );
}

export function Asker({ request: r }: { request: WaitingRequest }) {
  const ago = askedAgo(r.askedAt);
  return (
    <div className="inbox-asker">
      <Avatar name={r.requesterName} size={22} />
      <span>{r.requesterName}</span>
      {ago && <span>{ago}</span>}
    </div>
  );
}

export function WaitingRow({ request: r, onOpen, space, ...actions }: WaitingActions & { request: WaitingRequest; onOpen?: (r: WaitingRequest) => void; space?: string | null }) {
  return (
    <li className="myreq-row inbox-row" data-request={r.id}>
      <Cover art={r.art} kind={r.kind} />
      <div className="myreq-body">
        <h3>
          {/* On a phone the title opens the request's own page. */}
          {onOpen ? (
            <button type="button" className="inbox-open" onClick={() => onOpen(r)}>
              {r.title}
            </button>
          ) : (
            <TitleLink kind={r.kind} tmdbId={r.tmdbId} tvdbId={r.tvdbId}>{r.title}</TitleLink>
          )}{" "}
          <span>{requestKindText(r)}</span>
        </h3>
        <Asker request={r} />
        {/* The phone's list only names the size; the rest is on the request's page. */}
        {onOpen
          ? r.sizeBytes != null && <p>{aboutSize(r.sizeBytes)}</p>
          : (r.sizeBytes != null || r.freeBytes != null || r.quota) && (
              <p>
                {[
                  r.sizeBytes != null && `${aboutSize(r.sizeBytes)} in 4K. ${sizeBasis(r.kind)}`,
                  r.freeBytes != null && freeText(r.freeBytes),
                  r.quota && `${quotaText(r.kind, r.quota)}.`,
                ]
                  .filter(Boolean)
                  .join(" ")}
              </p>
            )}
        {/* On a phone it is on the request’s own page. */}
        {!onOpen && space && <p>{space}</p>}
      </div>
      <WaitingButtons request={r} {...actions} />
    </li>
  );
}
