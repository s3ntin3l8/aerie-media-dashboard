"use client";
// One read of /api/library/numbers or …/space, as the page is being looked at.
import { useCallback, useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";

export function useNumbers<T>(path: string): { data: T | null; failed: boolean; retry: () => void } {
  const url = useViewerUrl()(path);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ for?: string; data: T | null; failed: boolean }>({ data: null, failed: false });
  const key = `${url} ${attempt}`;
  useEffect(() => {
    const ctrl = new AbortController();
    void (async () => {
      try {
        const res = await fetch(url, { cache: "no-store", signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as T;
        if (!ctrl.signal.aborted) setState({ for: key, data, failed: false });
      } catch {
        if (!ctrl.signal.aborted) setState({ for: key, data: null, failed: true });
      }
    })();
    return () => ctrl.abort();
  }, [url, key]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const current = state.for === key;
  return { data: current ? state.data : null, failed: current && state.failed, retry };
}
