"use client";
// Reads GET /api/library/space/people; with `person` also that person's titles.
import { useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import type { SpacePeople } from "@/lib/media/spaceTypes";

/** null until the first answer; `failed` when there was none. `enabled` false reads nothing. */
export function usePeopleSpace(enabled = true, person?: string): { data: SpacePeople | null; failed: boolean } {
  const [state, setState] = useState<{ for?: string; data: SpacePeople | null; failed: boolean }>({ data: null, failed: false });
  const url = useViewerUrl()(`/api/library/space/people${person ? `?person=${encodeURIComponent(person)}` : ""}`);
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    void (async () => {
      try {
        const res = await fetch(url, { cache: "no-store", signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as SpacePeople;
        if (!ctrl.signal.aborted) setState({ for: url, data, failed: false });
      } catch {
        if (!ctrl.signal.aborted) setState({ for: url, data: null, failed: true });
      }
    })();
    return () => ctrl.abort();
  }, [enabled, url]);
  // Never one person's titles under another's name.
  return state.for === url ? { data: state.data, failed: state.failed } : { data: null, failed: false };
}
