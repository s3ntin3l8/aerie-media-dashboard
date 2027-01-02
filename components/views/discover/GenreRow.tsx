"use client";
// "Browse by genre": six tiles, and all of them on request.
import React, { useState } from "react";
import Link from "next/link";
import { useFeed } from "@/components/hooks/useFeed";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { Loading, Skeleton, useLate } from "@/components/Skeleton";
import { Section } from "@/components/views/discover/Section";
import { GENRE_TILES, genreHref, type Genre } from "@/lib/discoverBrowse";

const TITLE = "Browse by genre";

function Tile({ genre }: { genre: Genre }) {
  const [failed, setFailed] = useState(false);
  return (
    <li>
      <Link href={genreHref(genre)} className="genre-tile" prefetch={false}>
        {genre.backdrop && !failed && (
          // The name is on the tile, so the picture is decoration.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={genre.backdrop} alt="" loading="lazy" onError={() => setFailed(true)} />
        )}
        <span>{genre.name}</span>
      </Link>
    </li>
  );
}

function Placeholder() {
  const late = useLate();
  return (
    <Section id="genres" title={TITLE} className={late ? undefined : "disc-waiting"}>
      <Loading hold label={`Loading “${TITLE}”`}>
        <ul className="genre-row">
          {Array.from({ length: GENRE_TILES }, (_, i) => (
            <li key={i} className="genre-tile">
              <Skeleton w="100%" h="100%" />
            </li>
          ))}
        </ul>
      </Loading>
    </Section>
  );
}

/** For someone with `requests` read. The tiles are the movie genres; series are a tap away there. */
export function GenreRow() {
  const viewerUrl = useViewerUrl();
  const { items, loading } = useFeed<Genre>(viewerUrl("/api/discover/genres"), true);
  const [all, setAll] = useState(false);
  if (loading) return <Placeholder />;
  const movies = items.filter((g) => g.kind === "movie");
  const genres = movies.length > 0 ? movies : items;
  if (genres.length === 0) return null;
  return (
    <Section
      id="genres"
      title={TITLE}
      action={
        genres.length > GENRE_TILES && (
          <button type="button" className="disc-more genre-all" aria-expanded={all} onClick={() => setAll((v) => !v)}>
            {all ? "Fewer genres" : "All genres"}
          </button>
        )
      }
    >
      <ul className="genre-row" data-all={all || undefined} aria-label={TITLE}>
        {(all ? genres : genres.slice(0, GENRE_TILES)).map((genre) => (
          <Tile key={genre.id} genre={genre} />
        ))}
      </ul>
    </Section>
  );
}
