"use client";
// Importing several downloads, one after another. Leaving the page stops after the current one.
import { useCallback, useEffect, useRef, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { importDownload } from "@/app/(portal)/downloads/actions";
import { targetOf } from "@/components/downloads/useDownloadActions";
import { follow, outcome } from "@/components/downloads/useImport";
import type { DownloadItem, DownloadResult, Downloads } from "@/lib/media/downloadTypes";
import type { ImportChoice, ImportResult } from "@/lib/media/importTypes";

export interface ImportJob {
  item: DownloadItem;
  /** what its files are taken to be, for the result */
  name: string;
  choices: ImportChoice[];
}

export function summary(total: number, worked: number, failed: string[], running: string[]): DownloadResult {
  const parts = [`${worked} of ${total} imported.`];
  if (failed.length) parts.push(`Not imported: ${failed.join("; ")}.`);
  if (running.length) parts.push(`Still importing: ${running.join("; ")}.`);
  return { ok: failed.length === 0, message: parts.join(" ") };
}

const NONE: ReadonlySet<string> = new Set();

export function useImportAll({ mark, changed }: { mark: (key: string, busy: boolean) => void; changed: () => void }) {
  const viewerUrl = useViewerUrl();
  const [opened, setOpened] = useState<DownloadItem[] | null>(null);
  /** The downloads of the run that is going. */
  const [sent, setSent] = useState(NONE);
  const [progress, setProgress] = useState<{ at: number; total: number } | null>(null);
  const [result, setResult] = useState<DownloadResult | null>(null);
  const running = useRef(false);
  const gone = useRef(false);
  /** Still importing when we stopped asking: busy until the queue says it isn't waiting any more. */
  const locked = useRef(new Set<string>());
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);

  const start = useCallback(
    async (jobs: ImportJob[]) => {
      if (running.current) return;
      running.current = true;
      setResult(null);
      setSent(new Set(jobs.map((j) => j.item.key)));
      // All at once: none of them can be imported or removed by hand meanwhile.
      for (const j of jobs) mark(j.item.key, true);
      let worked = 0;
      const failed: string[] = [];
      const unfinished: string[] = [];
      for (const [n, { item, name, choices }] of jobs.entries()) {
        if (gone.current) return;
        setProgress({ at: n + 1, total: jobs.length });
        const sent = await importDownload(targetOf(item), choices).catch(
          (): ImportResult => ({ ok: false, message: "That couldn’t be sent. Please try again." }),
        );
        const status = sent.ok && sent.commandId ? await follow(sent.service!, sent.commandId, viewerUrl, () => gone.current) : null;
        if (gone.current) return;
        if (sent.ok && !status) {
          // It stays busy, so that it isn't sent a second time (see `settle`).
          locked.current.add(item.key);
          unfinished.push(name);
        } else {
          const end = status ? outcome(status) : sent;
          if (end.ok) worked++;
          else failed.push(`${name} (${end.message.replace(/\.$/, "")})`);
          mark(item.key, false);
        }
        changed();
      }
      running.current = false;
      setSent(NONE);
      setProgress(null);
      setResult(summary(jobs.length, worked, failed, unfinished));
    },
    [mark, changed, viewerUrl],
  );

  /** A newer queue: unlock what is gone or imports by now; if it gets stuck again it can be tried. */
  const settle = useCallback(
    ({ items, sources }: Downloads) => {
      for (const key of locked.current) {
        const item = items.find((i) => i.key === key);
        const answered = sources.some((s) => s.ok && key.startsWith(`${s.id}:`));
        if (item ? item.importable : !answered) continue;
        locked.current.delete(key);
        mark(key, false);
      }
    },
    [mark],
  );
  const close = useCallback(() => setOpened(null), []);
  const dismiss = useCallback(() => setResult(null), []);
  return { opened, open: setOpened, close, start, progress, running: progress !== null, sent, result, dismiss, settle };
}

export type ImportAll = ReturnType<typeof useImportAll>;
