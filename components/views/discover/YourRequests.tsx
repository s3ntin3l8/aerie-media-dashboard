import React from "react";
import Link from "next/link";
import { Cover } from "@/components/views/discover/Cover";
import { Section } from "@/components/views/discover/Section";
import { TitleLink } from "@/components/title/TitleLink";
import { RequestStanding } from "@/components/views/requests/RequestStanding";
import { requestKindText, type MyRequest } from "@/lib/media/requestStatusTypes";

export const REQUESTS_SHOWN = 3;

export const ALL_REQUESTS = <Link href="/requests?view=yours" className="disc-more">All requests</Link>;

export function YourRequests({ requests }: { requests: MyRequest[] }) {
  if (requests.length === 0) return null;
  return (
    <Section id="requests" title="Your requests" action={ALL_REQUESTS}>
      <ul className="disc-requests">
        {requests.slice(0, REQUESTS_SHOWN).map((r) => (
          <li key={r.id}>
            <Cover art={r.art} kind={r.kind} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="disc-name">
                <TitleLink kind={r.kind} tmdbId={r.tmdbId} tvdbId={r.tvdbId} art={r.art}>{r.title}</TitleLink>
              </div>
              <div className="disc-sub">{requestKindText(r)}</div>
              <RequestStanding request={r} />
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
