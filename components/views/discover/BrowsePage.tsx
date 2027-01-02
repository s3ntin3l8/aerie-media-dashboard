"use client";
// ============================================================
// AERIE — the pages behind Discover's rows: one genre
// (/discover/genre/…) and what comes out soon (/discover/soon)
// ============================================================
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFeed } from "@/components/hooks/useFeed";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { Icon } from "@/components/primitives";
import { GridPlaceholder, TitleGrid, UNAVAILABLE } from "@/components/views/discover/TitleGrid";
import { localToday } from "@/lib/days";
import { genreHref, genreIn, outSoon, releaseLine, type Genre } from "@/lib/discoverBrowse";
import type { MediaKind } from "@/lib/types";

const KINDS: { kind: MediaKind; label: string }[] = [
  { kind: "movie", label: "Movies" },
  { kind: "series", label: "Series" },
];

function Head({ title }: { title: string }) {
  return (
    <header>
      <Link href="/" className="browse-back">
        <span aria-hidden="true" className="browse-back-icon">
          <Icon name="chevron_left" size={20} />
        </span>
        Discover
      </Link>
      <h1>{title}</h1>
    </header>
  );
}

function Kinds({ current, href }: { current: MediaKind; href: (kind: MediaKind) => string | undefined }) {
  return (
    <nav className="browse-kinds" aria-label="Movies or series">
      {KINDS.map(({ kind, label }) => {
        const to = kind === current ? undefined : href(kind);
        return kind === current ? (
          <span key={kind} aria-current="page">{label}</span>
        ) : (
          to && (
            <Link key={kind} href={to} replace prefetch={false}>
              {label}
            </Link>
          )
        );
      })}
    </nav>
  );
}

export function GenrePage({ kind, id }: { kind: MediaKind; id: number }) {
  const viewerUrl = useViewerUrl();
  const router = useRouter();
  const { items: genres, loading } = useFeed<Genre>("/api/discover/genres", true);
  const genre = genres.find((g) => g.kind === kind && g.id === id);
  const ofKind = genres.filter((g) => g.kind === kind);
  return (
    <div className="browse custom-scrollbar">
      <Head title={genre?.name ?? "Genre"} />
      {loading ? (
        <GridPlaceholder />
      ) : !genre ? (
        // A kind without a single genre is one whose list couldn't be read.
        <p role="alert">{ofKind.length === 0 ? UNAVAILABLE : "There is no such genre."}</p>
      ) : (
        <>
          <div className="browse-bar">
            <Kinds
              current={kind}
              href={(other) => {
                const to = genreIn(genres, other, genre.name);
                return to && genreHref(to);
              }}
            />
            <select aria-label="Genre" value={genre.id} onChange={(e) => router.replace(genreHref({ kind, id: Number(e.target.value) }))}>
              {ofKind.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </div>
          <TitleGrid url={viewerUrl(`/api/discover/genre?kind=${kind}&id=${id}`)} label={genre.name} empty="Nothing in this genre." />
        </>
      )}
    </div>
  );
}

export function SoonPage({ kind }: { kind: MediaKind }) {
  const viewerUrl = useViewerUrl();
  return (
    <div className="browse custom-scrollbar">
      <Head title="Out soon" />
      <div className="browse-bar">
        <Kinds current={kind} href={(other) => `/discover/soon${other === "series" ? "?kind=series" : ""}`} />
      </div>
      <TitleGrid
        url={viewerUrl(`/api/discover/soon?kind=${kind}`)}
        label="Out soon"
        line={releaseLine}
        shown={(items) => outSoon(items, localToday())}
        empty="Nothing new is announced."
      />
    </div>
  );
}
