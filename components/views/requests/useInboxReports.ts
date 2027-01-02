"use client";
// The problem reports to deal with, read again every 15 seconds while the tab is shown.
import { useCallback, useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import type { InboxReports } from "@/lib/issues/types";

export const INBOX_REPORTS_POLL_MS = 15_000;
const UNREAD: InboxReports = { reports: [], ok: false };

/** null until the first answer. A later failure keeps the last list. `wanted`: the one a link names. */
export function useInboxReports(wanted: number | undefined): { data: InboxReports | null; reload: () => void } {
  const viewerUrl = useViewerUrl();
  const [data, setData] = useState<InboxReports | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    const read = async () => {
      let body: InboxReports | null = null;
      try {
        const res = await fetch(viewerUrl(`/api/issues/inbox${wanted ? `?report=${wanted}` : ""}`), { cache: "no-store", signal: ctrl.signal });
        const json = res.ok ? ((await res.json()) as InboxReports) : null;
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
    }, INBOX_REPORTS_POLL_MS);
    return () => {
      ctrl.abort();
      clearInterval(timer);
    };
  }, [wanted, version, viewerUrl]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data, reload };
}
