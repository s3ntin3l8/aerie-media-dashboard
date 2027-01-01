"use client";
// What the Downloads page does to a download: which rows are busy and the open dialog.
import { useCallback, useRef, useState } from "react";
import { useImport } from "@/components/downloads/useImport";
import { useImportAll } from "@/components/downloads/useImportAll";
import { useMessage } from "@/components/portal/MessageProvider";
import { useRefresh } from "@/components/portal/DataProvider";
import { grabNow, pauseDownload, removeDownload, resumeDownload } from "@/app/(portal)/downloads/actions";
import type { DownloadItem, DownloadResult, DownloadTarget, RemoveMode } from "@/lib/media/downloadTypes";

/** What a busy row is doing, so that the button that was pressed can show it. */
export type Doing = "import" | "import-all" | "retry" | "remove" | "start" | "pause";

const UNSENT: DownloadResult = { ok: false, message: "That couldn’t be sent. Please try again." };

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
  const [acting, setActing] = useState<ReadonlyMap<string, Doing>>(new Map());
  const { show: message } = useMessage();
  // State arrives a render late: this stops a second tap at once.
  const sending = useRef(new Set<string>());

  const show = useCallback(
    (result: DownloadResult) => message({ text: result.message, tone: result.ok ? "ok" : "failed" }),
    [message],
  );
  const mark = useCallback((key: string, on: boolean, what?: Doing) => {
    if (on) sending.current.add(key);
    else sending.current.delete(key);
    setBusy(new Set(sending.current));
    setActing((was) => {
      const next = new Map(was);
      if (on && what) next.set(key, what);
      else if (!on) next.delete(key);
      return next;
    });
  }, []);
  const changed = useCallback(() => {
    reload();
    refresh();
  }, [reload, refresh]);
  const importing = useImport({ mark, show, changed });
  const bulk = useImportAll({ mark, changed });

  const run = useCallback(
    async (item: DownloadItem, what: Doing, action: (target: DownloadTarget) => Promise<DownloadResult>) => {
      if (sending.current.has(item.key)) return;
      mark(item.key, true, what);
      const result = await action(targetOf(item)).catch(() => UNSENT);
      mark(item.key, false);
      show(result);
      changed();
    },
    [mark, show, changed],
  );

  const remove = useCallback(
    (item: DownloadItem, mode: RemoveMode, deleteFromClient: boolean, what: Doing = "remove") => {
      setRemoving(null);
      void run(item, what, (target) => removeDownload({ ...target, mode, deleteFromClient }));
    },
    [run],
  );
  const start = useCallback((item: DownloadItem) => void run(item, "start", grabNow), [run]);

  const setPaused = useCallback(
    (item: DownloadItem, paused: boolean) => void run(item, "pause", paused ? pauseDownload : resumeDownload),
    [run],
  );

  return { busy, acting, removing, setRemoving, remove, start, setPaused, bulk, ...importing };
}

export type DownloadActions = ReturnType<typeof useDownloadActions>;
