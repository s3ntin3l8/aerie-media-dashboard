import React from "react";
import Link from "next/link";
import { Cover } from "@/components/views/discover/Cover";
import { Section } from "@/components/views/discover/Section";
import { requestState, requestSubtitle } from "@/lib/discoverView";
import type { MediaRequest } from "@/lib/types";

export function YourRequests({ requests }: { requests: MediaRequest[] }) {
  if (requests.length === 0) return null;
  return (
    <Section id="requests" title="Your requests" action={<Link href="/requests" className="disc-more">All requests</Link>}>
      <ul className="disc-requests">
        {requests.map((r) => {
          const state = requestState(r);
          return (
            <li key={r.id}>
              <Cover art={r.art} kind={r.kind} />
              <div>
                <div className="disc-name">{r.title}</div>
                <div className="disc-sub">{requestSubtitle(r)}</div>
                <div className={`disc-state disc-state--${state.tone}`}>{state.text}</div>
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
