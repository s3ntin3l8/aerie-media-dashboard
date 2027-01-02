"use client";
// The person's own problem reports, read from their route and again while the tab is shown.
import { useCallback, useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import type { MyReports } from "@/lib/issues/types";

export const MY_REPORTS_POLL_MS = 30_000;
const UNREAD: MyReports = { reports: [], ok: false, linked: true };

/** null until the first answer. A later failure keeps the last list. */
export function useMyReports(enabled: boolean): { data: MyReports | null; reload: () => void } {
  const viewerUrl = useViewerUrl();
  const [data, setData] = useState<MyReports | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    const read = async () => {
      let body: MyReports | null = null;
      try {
        const res = await fetch(viewerUrl("/api/issues/mine"), { cache: "no-store", signal: ctrl.signal });
        const json = res.ok ? ((await res.json()) as MyReports) : null;
        body = json && Array.isArray(json.reports) ? json : null;
      } catch {
        // Read as not answered.
      }
      if (ctrl.signal.aborted) return;
      setData((old) => (body?.ok ? body : old?.ok ? old : (body ?? UNREAD)));
    };
    void read();
    const timer = setInterval(() => {
      if (!document.hidden) void read();
    }, MY_REPORTS_POLL_MS);
    return () => {
      ctrl.abort();
      clearInterval(timer);
    };
  }, [enabled, version, viewerUrl]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data: enabled ? data : null, reload };
}
