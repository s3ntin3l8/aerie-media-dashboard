"use client";
// ============================================================
// AERIE — a list read from its own route, once per visit
// ============================================================
import { useCallback, useEffect, useState } from "react";

/** Empty until it arrives, and on any failure. `reload` reads it again, keeping the old list meanwhile. */
export function useFeed<T>(url: string, enabled: boolean): { items: T[]; reload: () => void } {
  const [items, setItems] = useState<T[]>([]);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    fetch(url, { cache: "no-store", signal: ctrl.signal })
      .then(async (res) => {
        const body: unknown = res.ok ? await res.json() : [];
        setItems(Array.isArray(body) ? (body as T[]) : []);
      })
      .catch(() => {
        /* aborted or offline: keep what is there */
      });
    return () => ctrl.abort();
  }, [url, enabled, version]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { items: enabled ? items : [], reload };
}
