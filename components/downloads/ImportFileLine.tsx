"use client";
// One file of a download in an import list: the tick, what it is taken to be, the editor
// and why it wasn't imported by itself (ImportDialog.tsx, ImportAllDialog.tsx).
import React from "react";
import { ImportMatchEditor } from "@/components/downloads/ImportMatch";
import { complete, pickText, type Pick } from "@/components/downloads/importPick";
import { fmtBytes } from "@/lib/format";
import type { ImportCandidate } from "@/lib/media/importTypes";

export function ImportFileLine({
  serviceId,
  movie,
  seasons,
  file,
  pick,
  on,
  open,
  mark,
  onToggle,
  onOpen,
  onPick,
}: {
  serviceId: string;
  movie: boolean;
  /** The download's, for a series that doesn't say its own. */
  seasons: number[];
  file: ImportCandidate;
  pick: Pick;
  on: boolean;
  /** the editor is open */
  open: boolean;
  /** why this line needs a look */
  mark?: string;
  onToggle: () => void;
  onOpen: (open: boolean) => void;
  onPick: (pick: Pick) => void;
}) {
  return (
    <li data-on={on || undefined}>
      <label className="aerie-imp-file">
        <input type="checkbox" checked={on} onChange={onToggle} />
        <span>{file.path}</span>
      </label>
      <p className="aerie-imp-facts">{[file.quality, file.languages.join(", "), fmtBytes(file.sizeBytes)].filter(Boolean).join(" · ")}</p>
      {mark && <p className="aerie-imp-mark">{mark}</p>}
      <div className="aerie-imp-match">
        <p data-missing={!complete(pick, movie) || undefined}>{pickText(pick, movie)}</p>
        <button type="button" className="btn btn-secondary" aria-expanded={open} aria-label={`${open ? "Done" : "Change"}: ${file.path}`} onClick={() => onOpen(!open)}>
          {open ? "Done" : "Change"}
        </button>
      </div>
      {open && <ImportMatchEditor serviceId={serviceId} movie={movie} pick={pick} seasons={seasons} onChange={onPick} />}
      {file.warnings.length > 0 && (
        <ul className="aerie-imp-warnings" aria-label="Warnings">
          {file.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
    </li>
  );
}
