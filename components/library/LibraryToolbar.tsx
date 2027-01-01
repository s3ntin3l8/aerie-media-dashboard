"use client";
// The search field, the chips with their counts and the order of the list.
import React from "react";
import { Icon } from "@/components/primitives";
import { SlideMark } from "@/components/portal/SlideMark";
import { MAX_SEARCH, type LibraryState, type LibraryView } from "@/components/library/libraryUrl";
import type { LibraryKind, LibraryPage, LibrarySort } from "@/lib/media/libraryTypes";

const SORTS: [LibrarySort, string][] = [["added", "Recently added"], ["title", "Title"], ["year", "Newest first"], ["size", "Largest first"]];

const figure = (n: number) => n.toLocaleString("en-GB");

export function LibrarySearch({ value, total, phone, onChange, onSubmit }: { value: string; total?: number; phone: boolean; onChange: (v: string) => void; onSubmit: () => void }) {
  const words = total === undefined ? "Search the library" : `Search ${figure(total)} ${total === 1 ? "title" : "titles"}`;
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

export function LibraryChips({ view, counts, sources, write, onView }: { view: LibraryView; counts?: LibraryPage["counts"]; sources?: LibraryPage["sources"]; write: boolean; onView: (v: LibraryView) => void }) {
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
  ];
  return (
    <div className="aerie-lib-chips" role="group" aria-label="Show">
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
