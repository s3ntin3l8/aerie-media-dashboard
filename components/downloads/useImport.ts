"use client";
// Importing a stuck download: the open dialog, the send, and following the command to its end.
import { useCallback, useEffect, useRef, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { importDownload } from "@/app/(portal)/downloads/actions";
import { targetOf, type Doing } from "@/components/downloads/useDownloadActions";
import { FINAL_STATUSES } from "@/lib/media/monitorTypes";
import type { DownloadItem, DownloadResult } from "@/lib/media/downloadTypes";
import type { ImportChoice, ImportResult, ImportStatus } from "@/lib/media/importTypes";

export const IMPORT_POLL_MS = 1_500;
/** Two minutes; a big file that has to be copied takes longer and is left to the page. */
export const IMPORT_POLLS = 80;

/** null: still running when we stopped asking, or it can't be asked about. */
export async function follow(service: string, commandId: number, viewerUrl: (url: string) => string, gone: () => boolean): Promise<ImportStatus | null> {
  for (let i = 0; i < IMPORT_POLLS; i++) {
    await new Promise((resolve) => setTimeout(resolve, IMPORT_POLL_MS));
    if (gone()) return null;
    const res = await fetch(viewerUrl(`/api/downloads/command?service=${service}&id=${commandId}`), { cache: "no-store" }).catch(() => null);
    if (res?.status === 404) return null;
    if (!res?.ok) continue;
    const status = (await res.json()) as ImportStatus;
    if (FINAL_STATUSES.includes(status.status)) return status;
  }
  return null;
}

export function outcome(status: ImportStatus | null): DownloadResult {
  if (!status) return { ok: true, message: "Still importing. This page shows when it’s done." };
  const reason = status.message ? ` ${status.message}` : "";
  if (status.status !== "completed") return { ok: false, message: `The import failed.${reason}` };
  if (status.stuck) return { ok: false, message: "It’s still stuck. The download says why." };
  return { ok: true, message: "Imported." };
}

export function useImport({
  mark,
  show,
  changed,
}: {
  mark: (key: string, busy: boolean, what?: Doing) => void;
  show: (result: DownloadResult) => void;
  changed: () => void;
}) {
  const viewerUrl = useViewerUrl();
  const [importing, setImporting] = useState<DownloadItem | null>(null);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);

  /** A refusal is for the dialog, which stays open; once started, the row follows it. */
  const importFiles = useCallback(
    async (item: DownloadItem, choices: ImportChoice[]): Promise<ImportResult> => {
      mark(item.key, true, "import");
      const result = await importDownload(targetOf(item), choices).catch(
        (): ImportResult => ({ ok: false, message: "That couldn’t be sent. Please try again." }),
      );
      if (!result.ok || !result.commandId) {
        mark(item.key, false);
        changed();
        return result;
      }
      setImporting(null);
      show(result);
      void follow(result.service!, result.commandId, viewerUrl, () => gone.current).then((status) => {
        if (gone.current) return;
        mark(item.key, false);
        show(outcome(status));
        changed();
      });
      return result;
    },
    [mark, show, changed, viewerUrl],
  );

  return { importing, setImporting, importFiles };
}
