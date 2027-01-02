"use client";
// ============================================================
// AERIE — one film series (/library/collection/{id})
// Every movie of it by year: those here lead to their page, the
// others say whether they were asked for, or can be asked for.
// ============================================================
import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { usePageTitle } from "@/components/hooks/usePageTitle";
import { hereText } from "@/components/library/CollectionGrid";
import { libraryHref } from "@/components/library/memory";
import { useRefresh } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { Icon } from "@/components/primitives";
import { RequestDialog } from "@/components/requests/RequestDialog";
import { Loading, Skeleton, SkeletonLine } from "@/components/Skeleton";
import { TitleLink } from "@/components/title/TitleLink";
import { Cover } from "@/components/views/discover/Cover";
import { atLeast } from "@/lib/auth/sections";
import { titleState } from "@/lib/discoverView";
import type { CollectionDetail, CollectionMovie } from "@/lib/media/collectionTypes";
import { sharpness } from "@/lib/media/titleText";
import type { RequestStatus } from "@/lib/types";
import "@/styles/discover.css";
import "@/styles/collections.css";

type Read = { status: "loading" | "gone" | "failed" } | { status: "ready"; collection: CollectionDetail };

function useCollection(id: number) {
  const viewerUrl = useViewerUrl();
  const [read, setRead] = useState<Read>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(viewerUrl(`/api/library/collections/${id}`), { cache: "no-store", signal: ctrl.signal })
      .then(async (res) => {
        if (res.status === 404) return setRead({ status: "gone" });
        const body = res.ok ? ((await res.json()) as CollectionDetail) : null;
        if (!body || !Array.isArray(body.movies)) throw new Error("unreadable");
        setRead({ status: "ready", collection: body });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setRead({ status: "failed" });
      });
    return () => ctrl.abort();
  }, [id, attempt, viewerUrl]);
  const retry = useCallback(() => {
    setRead({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);
  return { read, retry };
}

/** To the collections as they were left, else to all of them. */
function Back() {
  const left = libraryHref();
  return (
    <Link href={left.includes("view=collections") ? left : "/library?view=collections"} className="aerie-coll-back" scroll={false}>
      <span aria-hidden="true">
        <Icon name="chevron_left" size={20} />
      </span>
      Collections
    </Link>
  );
}

function Movie({ movie, sent, onRequest }: { movie: CollectionMovie; sent?: RequestStatus; onRequest?: () => void }) {
  // Without an answer from Seerr there is nothing to say of a missing movie.
  const state = !movie.here && (movie.state !== undefined || sent) ? titleState({ state: movie.state ?? null }, sent) : undefined;
  return (
    <li data-missing={!movie.here || undefined}>
      <Cover art={movie.art} kind="movie" />
      <div className="disc-name">
        <TitleLink kind="movie" tmdbId={movie.tmdbId} art={movie.art}>{movie.title}</TitleLink>
      </div>
      <div className="disc-sub">{movie.year ? `Movie, ${movie.year}` : "Movie"}</div>
      {movie.here && (
        <div className="disc-state aerie-coll-ready">
          <Icon name="check" size={16} />
          {sharpness(movie.resolution) ?? "Here"}
        </div>
      )}
      {state?.kind === "requestable"
        ? onRequest && (
            <button type="button" className="btn btn-tonal disc-request" aria-label={`Request ${movie.title}`} onClick={onRequest}>
              <Icon name="add" size={18} /> Request
            </button>
          )
        : state && <div className={`disc-state disc-state--${state.kind === "library" ? "ready" : "way"}`}>{state.text}</div>}
    </li>
  );
}

export function Collection({ id }: { id: number }) {
  const { read, retry } = useCollection(id);
  const { levels } = usePortal();
  const refresh = useRefresh();
  const [pick, setPick] = useState<CollectionMovie | null>(null);
  // Requests made here: Seerr's answer is kept for a moment, so it is remembered here.
  const [sent, setSent] = useState<Record<number, RequestStatus>>({});
  const mayRequest = atLeast(levels, "requests", "write");
  const collection = read.status === "ready" ? read.collection : undefined;
  usePageTitle(collection?.name);

  return (
    <div className="aerie-coll custom-scrollbar">
      <Back />
      {read.status === "loading" && (
        <Loading label="Loading the collection…">
          <SkeletonLine w="40%" />
          <ul className="aerie-coll-movies">
            {Array.from({ length: 3 }, (_, i) => (
              <li key={i}>
                <div className="disc-cover">
                  <Skeleton w="100%" h="100%" />
                </div>
              </li>
            ))}
          </ul>
        </Loading>
      )}
      {read.status === "gone" && <h1>We can’t find that collection.</h1>}
      {read.status === "failed" && (
        <>
          <h1>This collection can’t be shown right now.</h1>
          <button type="button" className="btn btn-tonal" data-offline-ok onClick={retry}>
            <Icon name="refresh" size={18} /> Try again
          </button>
        </>
      )}
      {collection && (
        <>
          <h1>{collection.name}</h1>
          {collection.overview && <p className="aerie-coll-text">{collection.overview}</p>}
          <p className="aerie-coll-count">{hereText(collection)}</p>
          <ul className="aerie-coll-movies" aria-label="Movies">
            {collection.movies.map((m) => (
              <Movie key={m.tmdbId} movie={m} sent={sent[m.tmdbId]} onRequest={mayRequest ? () => setPick(m) : undefined} />
            ))}
          </ul>
        </>
      )}
      {pick && (
        <RequestDialog
          target={{ tmdbId: pick.tmdbId, kind: "movie", title: pick.title, year: pick.year, art: pick.art }}
          onClose={() => setPick(null)}
          onSent={(result) => {
            if (!result.ok) return;
            setSent((s) => ({ ...s, [pick.tmdbId]: result.autoApproved ? "approved" : "pending" }));
            refresh();
          }}
        />
      )}
    </div>
  );
}
