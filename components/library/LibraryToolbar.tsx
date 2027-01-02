"use client";
// The search field, the chips with their counts, the genre and the order of the list.
import React, { useEffect, useRef } from "react";
import { Icon } from "@/components/primitives";
import { SlideMark } from "@/components/portal/SlideMark";
import { MAX_SEARCH, type LibraryState, type LibraryView } from "@/components/library/libraryUrl";
import { genreLabel, type GenreCount } from "@/lib/media/genres";
import type { LibraryKind, LibraryPage, LibrarySort } from "@/lib/media/libraryTypes";

const SORTS: [LibrarySort, string][] = [["added", "Recently added"], ["title", "Title"], ["year", "Newest first"], ["size", "Largest first"]];

const figure = (n: number) => n.toLocaleString("en-GB");

export function LibrarySearch({ value, total, noun = "title", phone, onChange, onSubmit }: { value: string; total?: number; noun?: "title" | "collection"; phone: boolean; onChange: (v: string) => void; onSubmit: () => void }) {
  const words = total === undefined ? `Search ${noun === "title" ? "the library" : "the collections"}` : `Search ${figure(total)} ${total === 1 ? noun : `${noun}s`}`;
  return (
    <form
      role="search"
      className="aerie-lib-search"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <span aria-hidden="true">
        <Icon name="search" size={20} />
      </span>
      <input type="search" aria-label={words} placeholder={words} value={value} maxLength={MAX_SEARCH} onChange={(e) => onChange(e.target.value)} />
      {!phone && <button type="submit" className="btn btn-primary">Search</button>}
    </form>
  );
}

export function LibraryChips({ view, counts, sources, write, collections, onView }: { view: LibraryView; counts?: LibraryPage["counts"]; sources?: LibraryPage["sources"]; write: boolean; collections?: number; onView: (v: LibraryView) => void }) {
  // No number for what can't be read: an unreadable source counts as empty, which would be a lie.
  const figures = (kind: LibraryKind) => (sources?.some((s) => s.kind === kind && !s.ok) ? undefined : counts?.[kind]);
  const movie = figures("movie");
  const series = figures("series");
  const both = (of: "all" | "missing" | "cutoff") => (movie && series ? (movie[of] ?? 0) + (series[of] ?? 0) : undefined);
  const chips: [LibraryView, string, number?][] = [
    ["all", "Everything", both("all")],
    ["movie", "Movies", movie?.all],
    ["series", "Series", series?.all],
    ...(write ? ([["missing", "Missing", both("missing")], ["cutoff", "Below cutoff", both("cutoff")]] as [LibraryView, string, number?][]) : []),
    // Last, and only with Radarr.
    ...(collections !== undefined || view === "collections" ? ([["collections", "Collections", collections]] as [LibraryView, string, number?][]) : []),
  ];
  // The chips scroll sideways on a narrow screen: the chosen one is brought into sight.
  const bar = useRef<HTMLDivElement>(null);
  // Also when the numbers arrive, which widens the chips.
  const shown = chips.map(([, , n]) => n).join();
  useEffect(() => {
    const el = bar.current;
    const chosen = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!el || !chosen) return;
    const box = el.getBoundingClientRect();
    const own = chosen.getBoundingClientRect();
    if (own.right > box.right) el.scrollLeft += own.right - box.right + 16;
    else if (own.left < box.left) el.scrollLeft -= box.left - own.left + 16;
  }, [view, shown]);
  return (
    <div ref={bar} className="aerie-lib-chips" role="group" aria-label="Show">
      <SlideMark />
      {chips.map(([value, label, n]) => (
        <button key={value} type="button" aria-pressed={view === value} onClick={() => onView(value)}>
          {label}
          {n !== undefined && ` ${figure(n)}`}
        </button>
      ))}
    </div>
  );
}

/** A native select, shown as a button; on a phone as its icon alone. */
export function LibrarySortControl({ sort, write, phone, onSort }: { sort: LibraryState["sort"]; write: boolean; phone: boolean; onSort: (s: LibrarySort) => void }) {
  const options = SORTS.filter(([value]) => write || value !== "size");
  return (
    <label className="aerie-lib-sort">
      <span aria-hidden="true">
        <Icon name="swap_vert" size={20} />
      </span>
      {!phone && <span aria-hidden="true">{SORTS.find(([value]) => value === sort)?.[1]}</span>}
      <select aria-label="Sort by" value={sort} onChange={(e) => onSort(e.target.value as LibrarySort)}>
        {options.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** A native select, shown as a button that names the chosen genre. */
function GenreSelect({ genre, genres, cross, onGenre }: { genre: string; genres?: GenreCount[]; cross?: boolean; onGenre: (key: string) => void }) {
  const known = genres?.find((g) => g.key === genre);
  // A genre from a link or another kind is still named, and stays chosen.
  const name = genre ? (known?.name ?? genreLabel(genre)) : "All genres";
  return (
    <label className="aerie-lib-sort aerie-lib-genre">
      <span aria-hidden="true">{name}</span>
      {!(genre && cross) && (
        <span aria-hidden="true">
          <Icon name="expand_more" size={20} />
        </span>
      )}
      <select aria-label="Genre" value={genre} onChange={(e) => onGenre(e.target.value)}>
        <option value="">All genres</option>
        {genre && !known && <option value={genre}>{name}</option>}
        {genres?.map((g) => (
          <option key={g.key} value={g.key}>
            {g.name} ({figure(g.count)})
          </option>
        ))}
      </select>
    </label>
  );
}

/** On a desktop beside the order. */
export function LibraryGenreControl(props: React.ComponentProps<typeof GenreSelect>) {
  return (
    <div className="aerie-lib-genrebox" data-chosen={props.genre ? true : undefined}>
      <GenreSelect {...props} />
    </div>
  );
}

/** A phone's own line: the genre, a cross that clears it, and how many titles are listed. */
export function LibraryGenreLine({ total, ...props }: React.ComponentProps<typeof GenreSelect> & { total?: number }) {
  return (
    <div className="aerie-lib-genreline">
      <div className="aerie-lib-genrebox" data-chosen={props.genre ? true : undefined}>
        <GenreSelect {...props} cross />
        {props.genre && (
          <button type="button" className="aerie-lib-genreclear" aria-label="Clear genre" data-offline-ok onClick={() => props.onGenre("")}>
            <span aria-hidden="true">
              <Icon name="close" size={20} />
            </span>
          </button>
        )}
      </div>
      {total !== undefined && (
        <p aria-live="polite">
          {figure(total)} {total === 1 ? "title" : "titles"}
        </p>
      )}
    </div>
  );
}
