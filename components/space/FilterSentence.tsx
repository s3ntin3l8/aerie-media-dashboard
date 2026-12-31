// "Show movies over 40 GB": both words are choices.
import React from "react";
import { LIBRARY_KINDS, type LibraryKind } from "@/lib/media/libraryTypes";

export const SIZES: Record<LibraryKind, number[]> = { movie: [20, 30, 40, 50, 60, 80], series: [5, 10, 15, 20, 30] };

export interface Filter {
  kind: LibraryKind;
  minGb: Record<LibraryKind, number>;
}

/** What was stored, where it is still a choice. */
export function parseFilter(stored: string | null, fallback: Filter): Filter {
  try {
    const value = JSON.parse(stored ?? "null") as Partial<Filter> | null;
    const size = (kind: LibraryKind) => (SIZES[kind].includes(value?.minGb?.[kind] as number) ? (value!.minGb![kind] as number) : fallback.minGb[kind]);
    return {
      kind: LIBRARY_KINDS.includes(value?.kind as LibraryKind) ? (value!.kind as LibraryKind) : fallback.kind,
      minGb: { movie: size("movie"), series: size("series") },
    };
  } catch {
    return fallback;
  }
}

export function FilterSentence({ filter, onChange }: { filter: Filter; onChange: (next: Filter) => void }) {
  const { kind, minGb } = filter;
  return (
    <p className="opt-sentence">
      Show{" "}
      <select aria-label="Movies or series" value={kind} onChange={(e) => onChange({ ...filter, kind: e.target.value as LibraryKind })}>
        <option value="movie">movies</option>
        <option value="series">series</option>
      </select>{" "}
      over{" "}
      <select aria-label="Size limit" value={minGb[kind]} onChange={(e) => onChange({ ...filter, minGb: { ...minGb, [kind]: Number(e.target.value) } })}>
        {SIZES[kind].map((gb) => (
          <option key={gb} value={gb}>{`${gb} GB`}</option>
        ))}
      </select>
      {kind === "series" && " per episode"}
    </p>
  );
}
