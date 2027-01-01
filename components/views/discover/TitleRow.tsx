import React from "react";
import { Icon } from "@/components/primitives";
import { Cover } from "@/components/views/discover/Cover";
import { Section } from "@/components/views/discover/Section";
import { TitleLink } from "@/components/title/TitleLink";
import { titleKey, titleState } from "@/lib/discoverView";
import type { DiscoverItem, RequestStatus } from "@/lib/types";

/** Posters that say whether each title is here, on its way, or can be asked for. */
export function TitleRow({
  id,
  title,
  items,
  sent,
  onRequest,
}: {
  id: string;
  title: string;
  items: DiscoverItem[];
  /** states of requests made on this page, by titleKey */
  sent: Record<string, RequestStatus>;
  /** absent without `requests` write: no Request buttons */
  onRequest?: (item: DiscoverItem) => void;
}) {
  if (items.length === 0) return null;
  return (
    <Section id={id} title={title}>
      {/* On a phone this scrolls sideways, so the keyboard must be able to reach it. */}
      <ul className="disc-row" tabIndex={0} aria-label={title}>
        {items.map((item) => {
          const state = titleState(item, sent[titleKey(item)]);
          return (
            <li key={titleKey(item)}>
              <Cover art={item.art} kind={item.kind} />
              <div className="disc-name">
                <TitleLink kind={item.kind} tmdbId={Number(item.id)} tvdbId={item.tvdbId} art={item.art}>{item.title}</TitleLink>
              </div>
              <div className="disc-sub">{`${item.kind === "series" ? "Series" : "Movie"}${item.year ? `, ${item.year}` : ""}`}</div>
              {state.kind === "requestable" ? (
                onRequest && (
                  <button type="button" className="btn btn-tonal disc-request" aria-label={`Request ${item.title}`} onClick={() => onRequest(item)}>
                    <Icon name="add" size={18} /> Request
                  </button>
                )
              ) : (
                <div className={`disc-state disc-state--${state.kind === "library" ? "ready" : "way"}`}>
                  {state.kind === "library" && <Icon name="check" size={16} />}
                  {state.text}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
