"use client";
// Reads GET /api/library/leaving. Without it the pages show nothing of the list.
// `data` is null until the first answer; `failed` tells that apart from none.
import { useCallback, useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import type { LeavingList } from "@/lib/media/leavingTypes";

export function useLeaving(enabled: boolean, mine = false) {
  const viewerUrl = useViewerUrl();
  const [data, setData] = useState<LeavingList | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    fetch(viewerUrl(`/api/library/leaving${mine ? "?mine=1" : ""}`), { cache: "no-store", signal: ctrl.signal })
      .then(async (res) => {
        const list = res.ok ? ((await res.json()) as Partial<LeavingList> | null) : null;
        if (!Array.isArray(list?.items)) return setFailed(true);
        setData(list as LeavingList);
        setFailed(false);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(true);
      });
    return () => ctrl.abort();
  }, [enabled, mine, version, viewerUrl]);
  return { data: enabled ? data : null, failed: enabled && failed, reload: useCallback(() => setVersion((v) => v + 1), []) };
}
