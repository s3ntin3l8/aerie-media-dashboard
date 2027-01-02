"use client";
// ============================================================
// AERIE — import a stuck download by hand
// The files Radarr or Sonarr found, what each is taken to be, and
// what kept it from being added. A card on a desktop, the whole
// screen on a phone (styles/downloads-import.css).
// ============================================================
import React, { useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { ModalShell } from "@/components/modals/ModalShell";
import { ImportFileLine } from "@/components/downloads/ImportFileLine";
import { filesUrl, readImportFiles } from "@/components/downloads/importFiles";
import { choiceOf, complete, firstPick, firstSelected, type Pick } from "@/components/downloads/importPick";
import { isMovie } from "@/components/downloads/text";
import type { DownloadItem } from "@/lib/media/downloadTypes";
import type { ImportCandidate, ImportChoice, ImportResult } from "@/lib/media/importTypes";
import { BusyButton } from "@/components/BusyButton";
import { RowPlaceholders } from "@/components/Placeholders";

interface Loaded {
  files: ImportCandidate[];
  picks: Record<number, Pick>;
  selected: number[];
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
  const url = useViewerUrl()(filesUrl(item));
  const season = item.seasons?.length === 1 ? item.seasons[0] : undefined;

  // `url` and `season` stay the same while the queue is polled; `item` doesn't.
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      const read = await readImportFiles(url, ctrl.signal);
      if (ctrl.signal.aborted) return;
      if ("error" in read) return setFailed(read.error);
      setLoaded({
        files: read.files,
        picks: Object.fromEntries(read.files.map((f) => [f.index, firstPick(f, season)])),
        selected: firstSelected(read.files),
      });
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
        <div className="aerie-imp-foot btn-foot">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <BusyButton className="btn btn-primary" busy={sending} busyText="Importing" disabled={!ready} onClick={() => void send()}>
            Import
          </BusyButton>
        </div>
      }
    >
      <div className="aerie-imp">
        {refused && <p className="aerie-imp-error" role="alert">{refused}</p>}
        {!loaded && !failed && <RowPlaceholders label="Looking at the files…" rows={movie ? 1 : 2} art={{ w: 22, h: 22, radius: 6 }} lines={3} />}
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
          {loaded?.files.map((f) => (
            <ImportFileLine
              key={f.index}
              serviceId={item.serviceId}
              movie={movie}
              seasons={item.seasons ?? []}
              file={f}
              pick={loaded.picks[f.index]}
              on={loaded.selected.includes(f.index)}
              open={editing === f.index}
              onToggle={() => toggle(f.index)}
              onOpen={(open) => setEditing(open ? f.index : undefined)}
              onPick={(next) => setPick(f.index, next)}
            />
          ))}
        </ul>
      </div>
    </ModalShell>
  );
}
