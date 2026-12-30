"use client";
// /downloads?import=<service>:<queue id> (importHref in lib/media/importTypes.ts) opens that
// download's import dialog, once, as soon as the queue is there.
import { useEffect, useRef } from "react";
import { sourceFromAlias } from "@/lib/sourceAlias";
import type { DownloadItem, Downloads } from "@/lib/media/downloadTypes";

export function useImportLink(data: Downloads | null, mayChange: boolean, open: (item: DownloadItem) => void) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !data || !mayChange) return;
    done.current = true;
    const url = new URL(window.location.href);
    const [service, queueId] = (url.searchParams.get("import") ?? "").split(":");
    if (!queueId) return;
    // A reload shouldn't open it again.
    url.searchParams.delete("import");
    window.history.replaceState(window.history.state, "", url);
    const item = data.items.find(
      (i) => i.importable && sourceFromAlias(i.serviceId) === sourceFromAlias(service) && i.queueIds.includes(Number(queueId)),
    );
    if (item) open(item);
  }, [data, mayChange, open]);
}
