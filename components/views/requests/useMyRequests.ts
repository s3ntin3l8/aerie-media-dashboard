"use client";
// The person's own requests, read from their route and again every 15 seconds while the tab is shown.
import { useCallback, useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import type { MyRequests } from "@/lib/media/requestStatusTypes";

export const MY_REQUESTS_POLL_MS = 15_000;
const UNREAD: MyRequests = { items: [], ok: false, linked: true };

/** null until the first answer. A later failure keeps the last list. */
export function useMyRequests(enabled: boolean): { data: MyRequests | null; loading: boolean; reload: () => void } {
  const viewerUrl = useViewerUrl();
  const [data, setData] = useState<MyRequests | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    const read = async () => {
      try {
        const res = await fetch(viewerUrl("/api/requests/mine"), { cache: "no-store", signal: ctrl.signal });
        const body = res.ok ? ((await res.json()) as MyRequests) : null;
        if (ctrl.signal.aborted) return;
        setData((old) => (body?.ok ? body : old?.ok ? old : (body ?? UNREAD)));
      } catch {
        if (!ctrl.signal.aborted) setData((old) => old ?? UNREAD);
      }
    };
    void read();
    const timer = setInterval(() => {
      if (!document.hidden) void read();
    }, MY_REQUESTS_POLL_MS);
    return () => {
      ctrl.abort();
      clearInterval(timer);
    };
  }, [enabled, version, viewerUrl]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data: enabled ? data : null, loading: enabled && data === null, reload };
}
