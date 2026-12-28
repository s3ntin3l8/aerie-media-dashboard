"use client";
// The wide picture, the question and the search field.
import React, { useState } from "react";
import { Icon } from "@/components/primitives";

export function Hero({ image, canSearch, canRequest, onSearch }: { image?: string; canSearch: boolean; canRequest: boolean; onSearch: (query: string) => void }) {
  const [query, setQuery] = useState("");
  const [failed, setFailed] = useState<string>();
  return (
    <header className="disc-hero">
      {image && image !== failed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="disc-hero-image" src={image} alt="" onError={() => setFailed(image)} />
      )}
      <div className="disc-hero-shade" />
      <div className="disc-hero-body">
        <h1>What do you want to watch?</h1>
        {canSearch && (
          <>
            <form
              role="search"
              className="disc-search"
              onSubmit={(e) => {
                e.preventDefault();
                onSearch(query.trim());
              }}
            >
              <Icon name="search" size={22} color="var(--on-surface-variant)" />
              <input
                type="search"
                enterKeyHint="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Movie or series"
                aria-label="Search for a movie or series"
              />
              <button type="submit" className="btn btn-primary">Search</button>
            </form>
            <p className="disc-hero-hint">{canRequest ? "See if it’s already here, or ask for it." : "See if it’s already here."}</p>
          </>
        )}
      </div>
    </header>
  );
}
