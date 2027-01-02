import React from "react";
import { Icon } from "@/components/primitives";
import { Cover } from "@/components/views/discover/Cover";
import { Section } from "@/components/views/discover/Section";
import { TitleLink } from "@/components/title/TitleLink";
import { titleKey, titleState } from "@/lib/discoverView";
import type { DiscoverItem, RequestStatus } from "@/lib/types";

const kindAndYear = (item: DiscoverItem) => `${item.kind === "series" ? "Series" : "Movie"}${item.year ? `, ${item.year}` : ""}`;

export interface TitleAnswers {
  /** states of requests made on this page, by titleKey */
  sent: Record<string, RequestStatus>;
  /** absent without `requests` write: no Request buttons */
  onRequest?: (item: DiscoverItem) => void;
  /** the line under the name; kind and year when absent */
  line?: (item: DiscoverItem) => string;
}

/** One title: poster, name, and whether it is here, on its way, or can be asked for. An `li`. */
export function TitleCard({ item, sent, onRequest, line = kindAndYear }: TitleAnswers & { item: DiscoverItem }) {
  const state = titleState(item, sent[titleKey(item)]);
  return (
    <li>
      <Cover art={item.art} kind={item.kind} />
      <div className="disc-name">
        <TitleLink kind={item.kind} tmdbId={Number(item.id)} tvdbId={item.tvdbId} art={item.art}>{item.title}</TitleLink>
      </div>
      <div className="disc-sub">{line(item)}</div>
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
}

/** A row of posters. */
export function TitleRow({
  id,
  title,
  items,
  action,
  ...answers
}: TitleAnswers & {
  id: string;
  title: string;
  items: DiscoverItem[];
  /** beside the heading */
  action?: React.ReactNode;
}) {
  if (items.length === 0) return null;
  return (
    <Section id={id} title={title} action={action}>
      {/* On a phone this scrolls sideways, so the keyboard must be able to reach it. */}
      <ul className="disc-row" tabIndex={0} aria-label={title}>
        {items.map((item) => (
          <TitleCard key={titleKey(item)} item={item} {...answers} />
        ))}
      </ul>
    </Section>
  );
}
