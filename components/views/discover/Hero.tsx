"use client";
// The wide picture, the question and the search field. While searching, only the field and a short heading.
import React, { useState } from "react";
import { Icon } from "@/components/primitives";

export function Hero({
  image,
  canSearch,
  canRequest,
  query,
  onQuery,
  onSearch,
  notice,
}: {
  image?: string;
  canSearch: boolean;
  canRequest: boolean;
  query: string;
  onQuery: (query: string) => void;
  /** Enter or the Search button: don't wait for typing to pause. */
  onSearch: () => void;
  /** Above the headline and the search field. */
  notice?: React.ReactNode;
}) {
  const [failed, setFailed] = useState<string>();
  const searching = canSearch && query.trim() !== "";
  return (
    <header className={searching ? "disc-hero disc-hero--searching" : "disc-hero"}>
      {!searching && image && image !== failed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="disc-hero-image" src={image} alt="" onError={() => setFailed(image)} />
      )}
      {!searching && <div className="disc-hero-shade" />}
      <div className="disc-hero-body">
        {notice}
        <h1>{searching ? "Is it here?" : "What do you want to watch?"}</h1>
        {canSearch && (
          <>
            {/* The field stays the same element in both layouts, so typing keeps the focus. */}
            <form
              role="search"
              className="disc-search"
              onSubmit={(e) => {
                e.preventDefault();
                onSearch();
              }}
            >
              <Icon name="search" size={22} color="var(--on-surface-variant)" />
              <input
                type="search"
                enterKeyHint="search"
                value={query}
                onChange={(e) => onQuery(e.target.value)}
                placeholder="Movie or series"
                aria-label="Search for a movie or series"
              />
              {!searching && <button type="submit" className="btn btn-primary">Search</button>}
            </form>
            {!searching && <p className="disc-hero-hint">{canRequest ? "See if it’s already here, or ask for it." : "See if it’s already here."}</p>}
          </>
        )}
      </div>
    </header>
  );
}
