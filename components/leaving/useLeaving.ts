"use client";
// Reads GET /api/library/leaving. Without it the pages show nothing of the list.
import { useCallback, useEffect, useState } from "react";
import type { LeavingList } from "@/lib/media/leavingTypes";

export function useLeaving(enabled: boolean, mine = false) {
  const [data, setData] = useState<LeavingList | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    fetch(`/api/library/leaving${mine ? "?mine=1" : ""}`, { cache: "no-store", signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) return;
        const list = (await res.json()) as Partial<LeavingList> | null;
        if (Array.isArray(list?.items)) setData(list as LeavingList);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [enabled, mine, version]);
  return { data: enabled ? data : null, reload: useCallback(() => setVersion((v) => v + 1), []) };
}
