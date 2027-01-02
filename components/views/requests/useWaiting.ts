"use client";
// The requests waiting for a decision, read again every 15 seconds while the tab is shown.
import { useCallback, useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import type { WaitingList } from "@/lib/requests/waitingTypes";

export const WAITING_POLL_MS = 15_000;
const UNREAD: WaitingList = { items: [], ok: false };

/** null until the first answer. A later failure keeps the last list. */
export function useWaiting(): { data: WaitingList | null; reload: () => void } {
  const viewerUrl = useViewerUrl();
  const [data, setData] = useState<WaitingList | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    const read = async () => {
      try {
        const res = await fetch(viewerUrl("/api/requests/waiting"), { cache: "no-store", signal: ctrl.signal });
        const body = res.ok ? ((await res.json()) as WaitingList) : null;
        if (ctrl.signal.aborted) return;
        setData((old) => (body?.ok ? body : old?.ok ? old : (body ?? UNREAD)));
      } catch {
        if (!ctrl.signal.aborted) setData((old) => old ?? UNREAD);
      }
    };
    void read();
    const timer = setInterval(() => {
      if (!document.hidden) void read();
    }, WAITING_POLL_MS);
    return () => {
      ctrl.abort();
      clearInterval(timer);
    };
  }, [version, viewerUrl]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data, reload };
}
