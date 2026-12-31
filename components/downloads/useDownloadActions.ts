"use client";
// What the Downloads page does to a download: which rows are busy, the open dialog and the toast.
import { useCallback, useRef, useState } from "react";
import { useImport } from "@/components/downloads/useImport";
import { useImportAll } from "@/components/downloads/useImportAll";
import { useRefresh } from "@/components/portal/DataProvider";
import { grabNow, pauseDownload, removeDownload, resumeDownload } from "@/app/(portal)/downloads/actions";
import type { DownloadItem, DownloadResult, DownloadTarget, RemoveMode } from "@/lib/media/downloadTypes";

const UNSENT: DownloadResult = { ok: false, message: "That couldn’t be sent. Please try again." };
export const TOAST_MS = 5_000;

/** How the server is told which download is meant: what this row shows. */
export const targetOf = (item: DownloadItem): DownloadTarget => ({
  serviceId: item.serviceId,
  ...(item.downloadId ? { downloadId: item.downloadId } : {}),
  queueId: item.queueIds[0],
  shown: { title: item.title, release: item.release },
});

export function useDownloadActions(reload: () => void) {
  const refresh = useRefresh();
  const [removing, setRemoving] = useState<DownloadItem | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [toast, setToast] = useState<DownloadResult | null>(null);
  // State arrives a render late: this stops a second tap at once.
  const sending = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const show = useCallback((result: DownloadResult) => {
    setToast(result);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), TOAST_MS);
  }, []);
  const mark = useCallback((key: string, on: boolean) => {
    if (on) sending.current.add(key);
    else sending.current.delete(key);
    setBusy(new Set(sending.current));
  }, []);
  const changed = useCallback(() => {
    reload();
    refresh();
  }, [reload, refresh]);
  const importing = useImport({ mark, show, changed });
  const bulk = useImportAll({ mark, changed });

  const run = useCallback(
    async (item: DownloadItem, action: (target: DownloadTarget) => Promise<DownloadResult>) => {
      if (sending.current.has(item.key)) return;
      mark(item.key, true);
      const result = await action(targetOf(item)).catch(() => UNSENT);
      mark(item.key, false);
      show(result);
      changed();
    },
    [mark, show, changed],
  );

  const remove = useCallback(
    (item: DownloadItem, mode: RemoveMode, deleteFromClient: boolean) => {
      setRemoving(null);
      void run(item, (target) => removeDownload({ ...target, mode, deleteFromClient }));
    },
    [run],
  );
  const start = useCallback((item: DownloadItem) => void run(item, grabNow), [run]);

  const setPaused = useCallback(
    (item: DownloadItem, paused: boolean) => void run(item, paused ? pauseDownload : resumeDownload),
    [run],
  );

  return { busy, toast, removing, setRemoving, remove, start, setPaused, bulk, ...importing };
}

export type DownloadActions = ReturnType<typeof useDownloadActions>;
