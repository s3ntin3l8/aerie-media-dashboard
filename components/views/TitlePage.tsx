"use client";
// ============================================================
// AERIE — one movie or series
// One tree for desktop and phone (styles/title.css). On a phone
// the main action stays at the bottom, in reach of the thumb; the others
// are in the page. The server already leaves out what a person may not read.
// ============================================================
import React from "react";
import { usePageTitle } from "@/components/hooks/usePageTitle";
import { Icon } from "@/components/primitives";
import { TitleLeaving } from "@/components/leaving/TitleLeaving";
import { usePortal } from "@/components/portal/PortalProvider";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { Cast } from "@/components/title/Cast";
import { ReleaseProvider } from "@/components/title/ReleaseProvider";
import { SearchProvider } from "@/components/title/SearchProvider";
import { Seasons } from "@/components/title/Seasons";
import { Similar } from "@/components/title/Similar";
import { ExtraSections } from "@/components/title/slots";
import { TitleActions } from "@/components/title/TitleActions";
import { TitleBack } from "@/components/title/TitleBack";
import { TitleContext } from "@/components/title/TitleContext";
import { TitleHeader } from "@/components/title/TitleHeader";
import { TitleInfo } from "@/components/title/TitleInfo";
import { TitleMenu } from "@/components/title/RemoveTitle";
import { TitlePlaceholder } from "@/components/title/TitlePlaceholder";
import { knownTitle } from "@/components/title/known";
import { useTitle } from "@/components/title/useTitle";
import { atLeast } from "@/lib/auth/sections";
import type { TitleDetail, TitleKind } from "@/lib/media/titleTypes";
import "@/styles/title.css";

function missing(t: TitleDetail, manages: boolean): string | undefined {
  if (!t.incomplete) return undefined;
  if (!manages || t.unavailable.length === 0) return "Some details are missing right now.";
  return `${t.unavailable.join(" and ")} didn’t respond. Some details are missing.`;
}

export function TitlePage({ kind, id }: { kind: TitleKind; id: number }) {
  const data = useTitle(kind, id);
  const { levels } = usePortal();
  const phone = useIsMobile();
  const manages = atLeast(levels, "library", "write");
  const { title, status } = data;
  const path = `/library/${kind}/${id}`;
  // The tab is named as soon as the heading is.
  usePageTitle(title?.title ?? (status === "loading" ? knownTitle(path)?.name : undefined));

  if (!title && status === "loading") return <TitlePlaceholder kind={kind} path={path} />;

  if (!title) {
    return (
      <div className="title-page title-page--empty">
        <TitleBack path={path} />
        {status === "gone" ? (
          <h1>We can’t find that title.</h1>
        ) : (
          <>
            <h1>This title can’t be shown right now.</h1>
            <button type="button" className="btn btn-tonal title-action" onClick={data.refresh}>
              <Icon name="refresh" size={18} /> Try again
            </button>
          </>
        )}
      </div>
    );
  }

  const note = missing(title, manages);
  return (
    <TitleContext.Provider value={data}>
      <SearchProvider key={`${kind}:${id}`} refresh={data.refresh}>
        <ReleaseProvider refresh={data.refresh}>
          <div className="title-page custom-scrollbar" data-phone={phone || undefined}>
            <TitleMenu key={`${kind}:${id}`} title={title} />
            <TitleHeader title={title} path={path}>
              <TitleActions title={title} part={phone ? "rest" : undefined} />
              {!phone && <TitleLeaving key={`${kind}:${id}`} title={title} />}
            </TitleHeader>
            <div className="title-body">
              {note && (
                <p className="title-note" role="status">
                  <Icon name="info" size={18} /> {note}
                </p>
              )}
              {kind === "series" && <Seasons title={title} manages={manages} />}
              <Cast key={`cast:${kind}:${id}:${phone}`} title={title} />
              <TitleInfo title={title} manages={manages} />
              <ExtraSections title={title} />
              {/* On a phone it is the last thing on the page. */}
              {phone && <TitleLeaving key={`${kind}:${id}`} title={title} />}
              <Similar key={`similar:${kind}:${id}`} kind={kind} id={id} />
            </div>
            {phone && <div className="title-footer btn-foot"><TitleActions title={title} part="main" /></div>}
          </div>
        </ReleaseProvider>
      </SearchProvider>
    </TitleContext.Provider>
  );
}
