"use client";
// Watch, Request and (with `library` write) Open in Radarr or Sonarr.
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/primitives";
import { useData } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { RequestDialog } from "@/components/requests/RequestDialog";
import { canSearch, TitleSearch } from "@/components/title/MonitoringControls";
import { MovieRelease } from "@/components/title/ReleaseButtons";
import { ExtraActions } from "@/components/title/slots";
import { useTitlePage } from "@/components/title/TitleContext";
import { atLeast } from "@/lib/auth/sections";
import { linkCtxFromServices, mediaLinks, type MediaLink } from "@/lib/media/links";
import { canAsk } from "@/lib/media/titleText";
import type { TitleDetail } from "@/lib/media/titleTypes";

/** The links a person has for this title: to watch it, and into Radarr or Sonarr. */
export function titleLinks(title: TitleDetail, links: ReturnType<typeof linkCtxFromServices>, manages: boolean): MediaLink[] {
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

function LinkButton({ link, primary }: { link: MediaLink; primary: boolean }) {
  const router = useRouter();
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
    <button type="button" className={className} onClick={() => router.push(link.deepPath ? `/s/${link.svc}?at=${encodeURIComponent(link.deepPath)}` : `/s/${link.svc}`)}>
      {content}
    </button>
  );
}

/**
 * A phone shows them in two places: the `main` one (Watch, else Request, else a movie's release choice, else the search) stays at
 * the bottom, the `rest` is in the page. Without `part`, all of them.
 */
export function TitleActions({ title, part }: { title: TitleDetail; part?: "main" | "rest" }) {
  const { services } = useData();
  const { levels } = usePortal();
  const { refresh } = useTitlePage();
  const [asking, setAsking] = useState(false);
  const manages = atLeast(levels, "library", "write");
  const links = titleLinks(title, linkCtxFromServices(services ?? []), manages);
  const watch = links.filter((l) => l.role === "watch");
  const ask = atLeast(levels, "requests", "write") && canAsk(title);
  const searchable = canSearch(title, manages);
  const choose = searchable && title.kind === "movie";
  const main = watch.length > 0 ? "watch" : ask ? "ask" : choose ? "choose" : searchable ? "search" : null;
  const shows = (action: typeof main) => !part || (action === main) === (part === "main");
  return (
    <div className="title-actions">
      {watch.map((l, i) => (!part || (i === 0) === (part === "main")) && <LinkButton key={l.svc} link={l} primary={i === 0} />)}
      {ask && shows("ask") && (
        <button type="button" className="btn btn-primary title-action" onClick={() => setAsking(true)}>
          <Icon name="add" size={18} /> Request
        </button>
      )}
      {choose && shows("choose") && <MovieRelease title={title} primary={part === "main"} />}
      {part === "main" ? main === "search" && <TitleSearch title={title} primary /> : <ExtraActions title={title} search={shows("search")} />}
      {part !== "main" &&
        links.filter((l) => l.role === "service").map((l) => <LinkButton key={l.svc} link={l} primary={false} />)}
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
