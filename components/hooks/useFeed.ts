"use client";
// ============================================================
// AERIE — a list read from its own route, once per visit
// ============================================================
import { useCallback, useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";

/**
 * Empty until it arrives, and on any failure. `loading` until the first answer or failure.
 * `reload` reads it again, keeping the old list meanwhile.
 */
export function useFeed<T>(url: string, enabled: boolean): { items: T[]; loading: boolean; reload: () => void } {
  const viewerUrl = useViewerUrl();
  const [items, setItems] = useState<T[]>([]);
  const [answered, setAnswered] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    fetch(viewerUrl(url), { cache: "no-store", signal: ctrl.signal })
      .then(async (res) => {
        const body: unknown = res.ok ? await res.json() : [];
        setItems(Array.isArray(body) ? (body as T[]) : []);
        setAnswered(true);
      })
      .catch(() => {
        // Aborted or offline: keep what is there.
        if (!ctrl.signal.aborted) setAnswered(true);
      });
    return () => ctrl.abort();
  }, [url, enabled, version, viewerUrl]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { items: enabled ? items : [], loading: enabled && !answered, reload };
}
