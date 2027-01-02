"use client";
// ============================================================
// AERIE — import several stuck episodes at once
// Every file of the downloads in one list, with what it is taken
// to be. Ticked at first: complete matches that no other file has.
// ============================================================
import React, { useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { ModalShell } from "@/components/modals/ModalShell";
import { ImportFileLine } from "@/components/downloads/ImportFileLine";
import { filesUrl, readImportFiles } from "@/components/downloads/importFiles";
import { choiceOf, complete, episodeKeys, firstPick, pickText, sharedKeys, type Pick } from "@/components/downloads/importPick";
import type { ImportJob } from "@/components/downloads/useImportAll";
import type { DownloadItem } from "@/lib/media/downloadTypes";
import type { ImportCandidate } from "@/lib/media/importTypes";
import { RowPlaceholders } from "@/components/Placeholders";

interface Line {
  id: string;
  item: DownloadItem;
  file: ImportCandidate;
  pick: Pick;
  on: boolean;
}
interface Loaded {
  lines: Line[];
  /** Downloads with nothing to list, and why. */
  unread: { item: DownloadItem; why: string }[];
}

const nameOf = (i: DownloadItem) => [i.title, i.subtitle].filter(Boolean).join(" ");

async function load(items: DownloadItem[], viewerUrl: (url: string) => string, signal: AbortSignal): Promise<Loaded> {
  const read = await Promise.all(items.map((item) => readImportFiles(viewerUrl(filesUrl(item)), signal)));
  const unread: Loaded["unread"] = [];
  const lines = read.flatMap((r, n) => {
    const item = items[n];
    if ("error" in r || r.files.length === 0) {
      unread.push({ item, why: "error" in r ? r.error : "There are no files to import in this download." });
      return [];
    }
    const season = item.seasons?.length === 1 ? item.seasons[0] : undefined;
    return r.files.map((file) => ({ id: `${item.key}#${file.index}`, item, file, pick: firstPick(file, season), on: false }));
  });
  const shared = sharedKeys(lines.map((l) => l.pick));
  return { unread, lines: lines.map((l) => ({ ...l, on: complete(l.pick, false) && !episodeKeys(l.pick).some((k) => shared.has(k)) })) };
}

/** One call per download, with its ticked files. */
function jobsOf(lines: Line[]): ImportJob[] {
  const jobs = new Map<string, { item: DownloadItem; lines: Line[] }>();
  for (const l of lines) {
    const job = jobs.get(l.item.key) ?? { item: l.item, lines: [] };
    job.lines.push(l);
    jobs.set(l.item.key, job);
  }
  return [...jobs.values()].map((j) => ({
    item: j.item,
    name: j.lines.map((l) => pickText(l.pick, false)).join(", "),
    choices: j.lines.map((l) => choiceOf(l.file, l.pick, false)),
  }));
}

export function ImportAllDialog({
  items: opened,
  onClose,
  onImport,
}: {
  items: DownloadItem[];
  onClose: () => void;
  onImport: (jobs: ImportJob[]) => void;
}) {
  // What was there when it opened: the queue is polled underneath.
  const [items] = useState(opened);
  const [loaded, setLoaded] = useState<Loaded>();
  const [editing, setEditing] = useState<string>();
  const [version, setVersion] = useState(0);

  const viewerUrl = useViewerUrl();
  useEffect(() => {
    const ctrl = new AbortController();
    void load(items, viewerUrl, ctrl.signal).then((next) => {
      if (!ctrl.signal.aborted) setLoaded(next);
    });
    return () => ctrl.abort();
  }, [items, version, viewerUrl]);

  const lines = loaded?.lines ?? [];
  const chosen = lines.filter((l) => l.on);
  const shared = sharedKeys(lines.map((l) => l.pick));
  const clashing = sharedKeys(chosen.map((l) => l.pick));
  const clash = clashing.size > 0;
  const ready = chosen.length > 0 && !clash && chosen.every((l) => complete(l.pick, false));

  const change = (id: string, next: Partial<Line>) =>
    setLoaded((l) => l && { ...l, lines: l.lines.map((x) => (x.id === id ? { ...x, ...next } : x)) });
  const markOf = (l: Line) => {
    if (!complete(l.pick, false)) return "Choose the episode to import this file.";
    // A ticked file whose twin is left out is settled; the one left out still says why.
    const twins = l.on ? clashing : shared;
    return episodeKeys(l.pick).some((k) => twins.has(k)) ? "Another file is for the same episode." : undefined;
  };

  return (
    <ModalShell
      open
      sheet
      onClose={onClose}
      title="Import all"
      sub={items[0].title}
      width={640}
      footer={
        <div className="aerie-imp-foot btn-foot">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" data-changes disabled={!ready} onClick={() => { onImport(jobsOf(chosen)); onClose(); }}>
            {chosen.length === 0 ? "Import" : `Import ${chosen.length} ${chosen.length === 1 ? "file" : "files"}`}
          </button>
        </div>
      }
    >
      <div className="aerie-imp">
        {!loaded && <RowPlaceholders label="Looking at the files…" rows={Math.min(items.length, 6)} art={{ w: 22, h: 22, radius: 6 }} lines={3} />}
        {clash && <p className="aerie-imp-error" role="alert">Two ticked files are for the same episode. Leave one out.</p>}
        {loaded && loaded.unread.length > 0 && (
          <>
            {loaded.unread.map((u) => (
              <p key={u.item.key} className="aerie-imp-error" role="alert">{nameOf(u.item)}: {u.why}</p>
            ))}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setLoaded(undefined);
                setEditing(undefined);
                setVersion((v) => v + 1);
              }}
            >
              Try again
            </button>
          </>
        )}
        <ul>
          {lines.map((l) => (
            <ImportFileLine
              key={l.id}
              serviceId={l.item.serviceId}
              movie={false}
              seasons={l.item.seasons ?? []}
              file={l.file}
              pick={l.pick}
              on={l.on}
              open={editing === l.id}
              mark={markOf(l)}
              onToggle={() => change(l.id, { on: !l.on })}
              onOpen={(open) => setEditing(open ? l.id : undefined)}
              onPick={(pick) => change(l.id, { pick })}
            />
          ))}
        </ul>
      </div>
    </ModalShell>
  );
}
