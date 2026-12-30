"use client";
// ============================================================
// AERIE — import a stuck download by hand
// The files Radarr or Sonarr found, what each is taken to be, and
// what kept it from being added. A card on a desktop, the whole
// screen on a phone (styles/downloads-import.css).
// ============================================================
import React, { useEffect, useState } from "react";
import { ModalShell } from "@/components/modals/ModalShell";
import { ImportMatchEditor } from "@/components/downloads/ImportMatch";
import { choiceOf, complete, firstPick, firstSelected, pickText, type Pick } from "@/components/downloads/importPick";
import { isMovie } from "@/components/downloads/text";
import { fmtBytes } from "@/lib/format";
import type { DownloadItem } from "@/lib/media/downloadTypes";
import type { ImportCandidate, ImportCandidates, ImportChoice, ImportResult } from "@/lib/media/importTypes";

interface Loaded {
  files: ImportCandidate[];
  picks: Record<number, Pick>;
  selected: number[];
}

function filesUrl(item: DownloadItem): string {
  const by = item.downloadId ? `downloadId=${encodeURIComponent(item.downloadId)}` : `queueId=${item.queueIds[0]}`;
  return `/api/downloads/import?service=${item.serviceId}&${by}`;
}

export function ImportDialog({
  item,
  onClose,
  onImport,
}: {
  item: DownloadItem;
  onClose: () => void;
  onImport: (choices: ImportChoice[]) => Promise<ImportResult>;
}) {
  const movie = isMovie(item.serviceId);
  const [loaded, setLoaded] = useState<Loaded>();
  const [failed, setFailed] = useState<string>();
  const [editing, setEditing] = useState<number>();
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState<string>();
  const [version, setVersion] = useState(0);
  const url = filesUrl(item);
  const season = item.seasons?.length === 1 ? item.seasons[0] : undefined;

  // `url` and `season` stay the same while the queue is polled; `item` doesn't.
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const res = await fetch(url, { cache: "no-store", signal: ctrl.signal });
        const body = (await res.json()) as ImportCandidates & { message?: string };
        if (ctrl.signal.aborted) return;
        if (!res.ok) {
          setFailed(res.status === 404 ? "It isn’t waiting to be imported any more." : `The files couldn’t be read. ${body.message ?? "Please try again."}`);
          return;
        }
        setLoaded({
          files: body.files,
          picks: Object.fromEntries(body.files.map((f) => [f.index, firstPick(f, season)])),
          selected: firstSelected(body.files),
        });
      } catch {
        if (!ctrl.signal.aborted) setFailed("The files couldn’t be read. Please try again.");
      }
    })();
    return () => ctrl.abort();
  }, [url, season, version]);

  const chosen = loaded?.files.filter((f) => loaded.selected.includes(f.index)) ?? [];
  const ready = chosen.length > 0 && chosen.every((f) => complete(loaded!.picks[f.index], movie));

  const send = async () => {
    setSending(true);
    setRefused(undefined);
    const result = await onImport(chosen.map((f) => choiceOf(f, loaded!.picks[f.index], movie)));
    if (result.ok) return;
    setSending(false);
    setRefused(result.message);
    if (result.changed) {
      setLoaded(undefined);
      setEditing(undefined);
      setVersion((v) => v + 1);
    }
  };

  const toggle = (index: number) =>
    setLoaded((l) => l && { ...l, selected: l.selected.includes(index) ? l.selected.filter((i) => i !== index) : [...l.selected, index] });
  const setPick = (index: number, pick: Pick) => setLoaded((l) => l && { ...l, picks: { ...l.picks, [index]: pick } });

  return (
    <ModalShell
      open
      sheet
      onClose={onClose}
      title={movie ? "Choose the movie" : "Choose the episode"}
      sub={[item.title, item.subtitle].filter(Boolean).join(", ")}
      width={640}
      footer={
        <div className="aerie-imp-foot">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={!ready || sending} onClick={() => void send()}>
            {sending ? "Importing…" : "Import"}
          </button>
        </div>
      }
    >
      <div className="aerie-imp">
        {refused && <p className="aerie-imp-error" role="alert">{refused}</p>}
        {!loaded && !failed && <p role="status">Looking at the files…</p>}
        {failed && (
          <>
            <p className="aerie-imp-error" role="alert">{failed}</p>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setFailed(undefined);
                setVersion((v) => v + 1);
              }}
            >
              Try again
            </button>
          </>
        )}
        {loaded?.files.length === 0 && <p>There are no files to import in this download.</p>}
        <ul>
          {loaded?.files.map((f) => {
            const pick = loaded.picks[f.index];
            const on = loaded.selected.includes(f.index);
            const open = editing === f.index;
            return (
              <li key={f.index} data-on={on || undefined}>
                <label className="aerie-imp-file">
                  <input type="checkbox" checked={on} onChange={() => toggle(f.index)} />
                  <span>{f.path}</span>
                </label>
                <p className="aerie-imp-facts">
                  {[f.quality, f.languages.join(", "), fmtBytes(f.sizeBytes)].filter(Boolean).join(" · ")}
                </p>
                <div className="aerie-imp-match">
                  <p data-missing={!complete(pick, movie) || undefined}>{pickText(pick, movie)}</p>
                  <button type="button" className="btn btn-secondary" aria-expanded={open} aria-label={`${open ? "Done" : "Change"}: ${f.path}`} onClick={() => setEditing(open ? undefined : f.index)}>
                    {open ? "Done" : "Change"}
                  </button>
                </div>
                {open && (
                  <ImportMatchEditor serviceId={item.serviceId} movie={movie} pick={pick} seasons={item.seasons ?? []} onChange={(next) => setPick(f.index, next)} />
                )}
                {f.warnings.length > 0 && (
                  <ul className="aerie-imp-warnings" aria-label="Warnings">
                    {f.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </ModalShell>
  );
}
