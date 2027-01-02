"use client";
// Watch, Request and (with `library` write) Add, or Open in Radarr or Sonarr.
import React, { useState } from "react";
import { Icon } from "@/components/primitives";
import { useLinkCtx } from "@/components/hooks/useLinkCtx";
import { usePortal } from "@/components/portal/PortalProvider";
import { useOpenApp } from "@/components/portal/useOpenApp";
import { RequestDialog } from "@/components/requests/RequestDialog";
import { AddDialog } from "@/components/title/AddDialog";
import { canSearch, TitleSearch } from "@/components/title/MonitoringControls";
import { MovieRelease } from "@/components/title/ReleaseButtons";
import { ExtraActions, LastActions } from "@/components/title/slots";
import { useTitlePage } from "@/components/title/TitleContext";
import { atLeast } from "@/lib/auth/sections";
import { mediaLinks, type MediaLink, type MediaLinkCtx } from "@/lib/media/links";
import { canAsk } from "@/lib/media/titleText";
import type { TitleDetail } from "@/lib/media/titleTypes";

/** The links a person has for this title: to watch it, and into Radarr or Sonarr. */
export function titleLinks(title: TitleDetail, links: MediaLinkCtx, manages: boolean): MediaLink[] {
  const here = !title.library || title.library.file != null || title.library.state === "available" || title.library.state === "partial";
  const all = mediaLinks(
    {
      kind: title.kind,
      state: "available",
      tmdbId: title.tmdbId,
      plexUrl: title.links.plexUrl,
      jellyfinItemId: title.links.jellyfinItemId,
      arrDeepPath: title.links.arrDeepPath,
    },
    links,
  );
  // Without a path there is nothing to open exactly this title with.
  return all.filter((l) => (l.role === "watch" ? here : manages && title.links.arrDeepPath != null));
}

function LinkButton({ link, primary, from }: { link: MediaLink; primary: boolean; from?: string }) {
  const openApp = useOpenApp();
  const className = `btn ${primary ? "btn-primary" : "btn-secondary"} title-action`;
  const content = (
    <>
      <Icon name={link.icon} size={18} /> {link.label}
    </>
  );
  if (link.kind === "external") {
    return (
      <a className={className} href={link.href} target="_blank" rel="noreferrer">
        {content}
      </a>
    );
  }
  return (
    <button type="button" className={className} onClick={() => openApp(link.svc, { at: link.deepPath, label: from })}>
      {content}
    </button>
  );
}

/** Only a title that certainly isn't there, with the id it is added by. */
function canAdd(title: TitleDetail): boolean {
  return title.libraryKnown && !title.library && Boolean(title.kind === "movie" ? title.tmdbId : title.tvdbId);
}

/**
 * A phone shows them in two places: the `main` one (Watch, else Request, else Add or a movie's release
 * choice, else the search) stays at
 * the bottom, the `rest` is in the page. Without `part`, all of them.
 */
export function TitleActions({ title, part }: { title: TitleDetail; part?: "main" | "rest" }) {
  const linkCtx = useLinkCtx();
  const { levels } = usePortal();
  const { refresh } = useTitlePage();
  const [asking, setAsking] = useState(false);
  const [adding, setAdding] = useState(false);
  const manages = atLeast(levels, "library", "write");
  const links = titleLinks(title, linkCtx, manages);
  const watch = links.filter((l) => l.role === "watch");
  const ask = atLeast(levels, "requests", "write") && canAsk(title);
  const add = manages && canAdd(title);
  const searchable = canSearch(title, manages);
  const choose = searchable && title.kind === "movie";
  const main = watch.length > 0 ? "watch" : ask ? "ask" : add ? "add" : choose ? "choose" : searchable ? "search" : null;
  const shows = (action: typeof main) => !part || (action === main) === (part === "main");
  return (
    <div className="title-actions">
      {watch.map((l, i) => (!part || (i === 0) === (part === "main")) && <LinkButton key={l.svc} link={l} primary={i === 0} from={title.title} />)}
      {ask && shows("ask") && (
        <button type="button" className="btn btn-primary title-action" onClick={() => setAsking(true)}>
          <Icon name="add" size={18} /> Request
        </button>
      )}
      {add && shows("add") && (
        <button type="button" className={`btn ${main === "add" ? "btn-primary" : "btn-secondary"} title-action`} onClick={() => setAdding(true)}>
          <Icon name="library_add" size={18} /> Add
        </button>
      )}
      {choose && shows("choose") && <MovieRelease title={title} primary={part === "main"} />}
      {part === "main" ? main === "search" && <TitleSearch title={title} primary /> : <ExtraActions title={title} search={shows("search")} />}
      {part !== "main" &&
        links.filter((l) => l.role === "service").map((l) => <LinkButton key={l.svc} link={l} primary={false} from={title.title} />)}
      {part !== "main" && <LastActions title={title} />}
      {adding && <AddDialog title={title} onClose={() => setAdding(false)} onSent={refresh} />}
      {asking && title.tmdbId && (
        <RequestDialog
          target={{ tmdbId: title.tmdbId, kind: title.kind, title: title.title ?? "This title", year: title.year, art: title.poster }}
          onClose={() => setAsking(false)}
          onSent={(result) => {
            if (result.ok) refresh();
          }}
        />
      )}
    </div>
  );
}
