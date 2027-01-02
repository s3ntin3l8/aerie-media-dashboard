"use client";
// What the library says when a service doesn't answer, when nothing is set up and when nothing is found.
import React from "react";
import Link from "next/link";
import { AppLink } from "@/components/portal/AppLink";
import { Icon } from "@/components/primitives";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";
import type { LibrarySource } from "@/lib/media/libraryTypes";

/** Radarr or Sonarr didn't answer: its titles may be old or missing. */
export function MissingSources({ sources }: { sources: LibrarySource[] }) {
  const visible = useVisibleServices("bare");
  return sources
    .filter((s) => !s.ok)
    .map((s) => {
      const titles = s.kind === "movie" ? "movies" : "series";
      // A hidden service arrives as an alias, which no visible service has: no name, no link.
      const service = visible.find((v) => v.id === s.id);
      return (
        <p key={s.id} className="aerie-lib-notice" role="status">
          <span aria-hidden="true">
            <Icon name="link_off" size={18} />
          </span>
          {service ? (
            <>
              <span>
                <strong>{s.name} isn’t responding,</strong> so {titles} may be missing here or out of date.
              </span>
              <AppLink app={s.id}>Open {s.name}</AppLink>
            </>
          ) : (
            <span>The {titles} can’t all be read right now.</span>
          )}
        </p>
      );
    });
}

export function NotSetUp({ admin }: { admin: boolean }) {
  return admin ? (
    <p className="aerie-lib-empty">
      Add Radarr or Sonarr with its API key to see your library here. <Link href="/admin">Open Settings</Link>
    </p>
  ) : (
    <p className="aerie-lib-empty">There is nothing to show here yet.</p>
  );
}

export function NoMatch({ q, mayRequest, onClear, onAllGenres }: { q: string; mayRequest: boolean; onClear: () => void; onAllGenres?: () => void }) {
  return (
    <div className="aerie-lib-empty">
      <p>Nothing in the library matches.</p>
      <div>
        {onAllGenres && (
          <button type="button" className="btn btn-tonal" onClick={onAllGenres}>
            Show all genres
          </button>
        )}
        <button type="button" className="btn btn-tonal" onClick={onClear}>
          Clear filters
        </button>
        {mayRequest && q && (
          <Link className="btn btn-primary" href={`/?q=${encodeURIComponent(q)}`}>
            Search everywhere
          </Link>
        )}
      </div>
    </div>
  );
}

export function Unreadable({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="aerie-lib-empty" role="alert">
      <p>The library can’t be read right now.</p>
      <div>
        <button type="button" className="btn btn-tonal" onClick={onRetry}>
          <span aria-hidden="true">
            <Icon name="refresh" size={18} />
          </span>
          Try again
        </button>
      </div>
    </div>
  );
}
