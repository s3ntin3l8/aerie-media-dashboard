"use client";
// One waiting request on a phone: its facts, with Decline and Approve at the bottom.
import React from "react";
import { Icon } from "@/components/primitives";
import { Cover } from "@/components/views/discover/Cover";
import { TitleLink } from "@/components/title/TitleLink";
import { Asker, WaitingButtons, type WaitingActions } from "@/components/views/requests/WaitingRow";
import { requestKindText } from "@/lib/media/requestStatusTypes";
import { aboutSize, freeText, quotaText, sizeBasis, type WaitingRequest } from "@/lib/requests/waitingTypes";

function Fact({ icon, title, sub }: { icon: string; title: string; sub?: string }) {
  return (
    <li>
      <Icon name={icon} size={20} />
      <div>
        <strong>{title}</strong>
        {sub && <p>{sub}</p>}
      </div>
    </li>
  );
}

export function WaitingDetail({ request: r, count, onBack, space, ...actions }: WaitingActions & { request: WaitingRequest; count: number; onBack: () => void; space?: string | null }) {
  return (
    <div className="inbox-detail" role="region" aria-label={r.title}>
      <button type="button" className="inbox-back" onClick={onBack}>
        <Icon name="chevron_left" size={20} /> {count} waiting
      </button>
      <div className="inbox-detail-head">
        <Cover art={r.art} kind={r.kind} />
        <div>
          <h1>
            <TitleLink kind={r.kind} tmdbId={r.tmdbId} tvdbId={r.tvdbId}>{r.title}</TitleLink>
          </h1>
          <p>{requestKindText(r)}</p>
          <Asker request={r} />
        </div>
      </div>
      <ul className="inbox-facts">
        {r.sizeBytes != null ? (
          <Fact icon="download" title={`${aboutSize(r.sizeBytes)} in 4K`} sub={[sizeBasis(r.kind), r.freeBytes != null && freeText(r.freeBytes)].filter(Boolean).join(" ")} />
        ) : (
          r.freeBytes != null && <Fact icon="hard_drive" title={freeText(r.freeBytes)} />
        )}
        {r.quota && <Fact icon="bookmark" title={quotaText(r.kind, r.quota)} />}
        {space && <Fact icon="hard_drive" title={space} />}
      </ul>
      <div className="inbox-detail-foot btn-foot">
        <WaitingButtons request={r} {...actions} />
      </div>
    </div>
  );
}
