"use client";
// ============================================================
// AERIE — search results: a list on a phone, a grid on a desktop
// Each title gets one clear answer and at most one action.
// ============================================================
import React from "react";
import { Icon } from "@/components/primitives";
import { useData } from "@/components/portal/DataProvider";
import { Cover } from "@/components/views/discover/Cover";
import { useOpenApp } from "@/components/portal/useOpenApp";
import { TitleLink } from "@/components/title/TitleLink";
import { SearchPlaceholder } from "@/components/views/discover/SearchPlaceholder";
import type { Search } from "@/components/views/discover/useSearch";
import { titleKey } from "@/lib/discoverView";
import { searchAnswer } from "@/lib/searchView";
import { linkCtxFromServices, mediaLinks, type MediaLink } from "@/lib/media/links";
import type { DiscoverItem, RequestStatus } from "@/lib/types";

const ICON = { library: "check", partial: "check", way: "download", waiting: "schedule", absent: null } as const;
const TONE = { library: "ready", partial: "ready", way: "way", waiting: "waiting", absent: "off" } as const;

function Watch({ link, title }: { link: MediaLink; title: string }) {
  const openApp = useOpenApp();
  const content = (
    <>
      <Icon name="play_arrow" size={18} /> Watch
    </>
  );
  if (link.kind === "external") {
    return (
      <a className="btn btn-primary disc-action" href={link.href} target="_blank" rel="noreferrer" aria-label={`Watch ${title}`}>
        {content}
      </a>
    );
  }
  return (
    <button type="button" className="btn btn-primary disc-action" aria-label={`Watch ${title}`} onClick={() => openApp(link.svc, { at: link.deepPath })}>
      {content}
    </button>
  );
}

export function SearchResults({
  search,
  sent,
  onRequest,
}: {
  search: Search;
  /** states of requests made on this page, by titleKey */
  sent: Record<string, RequestStatus>;
  /** absent without `requests` write: no Request buttons */
  onRequest?: (item: DiscoverItem) => void;
}) {
  const { services } = useData();
  const links = linkCtxFromServices(services ?? []);
  const { items, loading, failed, answered } = search;
  // While the next search runs the titles found before stay, under a note that says so.
  const note =
    loading ? "Searching…"
    : items.length > 0 ? null
    : failed ? "Searching doesn’t work right now."
    : `Nothing found for “${answered}”.`;

  return (
    <section className="disc-results-area" aria-label="Search results" aria-busy={loading}>
      <p role="status" className={note ? "disc-note" : "sr-only"}>
        {note ?? `${items.length} ${items.length === 1 ? "title" : "titles"} found`}
      </p>
      {failed && !loading && (
        <button type="button" className="btn btn-tonal disc-action" onClick={search.now}>
          <Icon name="refresh" size={18} /> Try again
        </button>
      )}
      {loading && items.length === 0 && <SearchPlaceholder />}
      {items.length > 0 && (
        <ul className="disc-results">
          {items.map((item) => {
            const answer = searchAnswer(item, sent[titleKey(item)]);
            const here = answer.kind === "library" || answer.kind === "partial";
            const watch = here
              ? mediaLinks(
                  { kind: item.kind, state: item.state, tmdbId: Number(item.id), plexUrl: item.plexUrl, jellyfinItemId: item.jellyfinItemId },
                  links,
                ).find((l) => l.role === "watch")
              : undefined;
            const icon = ICON[answer.kind];
            return (
              <li key={titleKey(item)}>
                <Cover art={item.art} kind={item.kind} />
                <div className="disc-result-body">
                  <h2 className="disc-name">
                    <TitleLink kind={item.kind} tmdbId={Number(item.id)} tvdbId={item.tvdbId} art={item.art}>{item.title}</TitleLink>
                  </h2>
                  <div className="disc-sub">{`${item.kind === "series" ? "Series" : "Movie"}${item.year ? `, ${item.year}` : ""}`}</div>
                  <div className={`disc-state disc-state--${TONE[answer.kind]}`}>
                    {icon && <Icon name={icon} size={16} />}
                    {answer.text}
                  </div>
                  {answer.kind === "way" && answer.progress != null && (
                    <div className="disc-progress" aria-hidden="true">
                      <span style={{ transform: `translateX(${answer.progress - 100}%)` }} />
                    </div>
                  )}
                  {watch && <Watch link={watch} title={item.title} />}
                  {answer.kind === "absent" && onRequest && (
                    <button type="button" className="btn btn-tonal disc-action" aria-label={`Request ${item.title}`} onClick={() => onRequest(item)}>
                      <Icon name="add" size={18} /> Request
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
