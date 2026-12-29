"use client";
// Watch, Request and (with `library` write) Open in Radarr or Sonarr.
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/primitives";
import { useData } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { RequestDialog } from "@/components/requests/RequestDialog";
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

export function TitleActions({ title }: { title: TitleDetail }) {
  const { services } = useData();
  const { levels } = usePortal();
  const { refresh } = useTitlePage();
  const [asking, setAsking] = useState(false);
  const links = titleLinks(title, linkCtxFromServices(services ?? []), atLeast(levels, "library", "write"));
  const ask = atLeast(levels, "requests", "write") && canAsk(title);
  return (
    <div className="title-actions">
      {links
        .filter((l) => l.role === "watch")
        .map((l, i) => (
          <LinkButton key={l.svc} link={l} primary={i === 0} />
        ))}
      {ask && (
        <button type="button" className="btn btn-primary title-action" onClick={() => setAsking(true)}>
          <Icon name="add" size={18} /> Request
        </button>
      )}
      {links
        .filter((l) => l.role === "service")
        .map((l) => (
          <LinkButton key={l.svc} link={l} primary={false} />
        ))}
      <ExtraActions title={title} />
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
