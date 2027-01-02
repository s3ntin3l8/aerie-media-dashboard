"use client";
// ============================================================
// AERIE — the number of stuck downloads, for the navigation
// Read once a minute from its own small route (not part of the
// snapshot). The Downloads page reports what it reads, so the
// number follows the page at once while it is open.
// ============================================================
import { useEffect, useSyncExternalStore } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";

export const STUCK_POLL_MS = 60_000;

let count = 0;
const listeners = new Set<() => void>();

export function reportStuck(next: number): void {
  if (next === count) return;
  count = next;
  listeners.forEach((l) => l());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** 0 for anyone without `downloads` read, who is never asked for. A failed read keeps the last number. */
export function useStuckCount(enabled: boolean): number {
  const viewerUrl = useViewerUrl();
  const value = useSyncExternalStore(subscribe, () => count, () => 0);
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    const read = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(viewerUrl("/api/downloads/stuck"), { cache: "no-store", signal: ctrl.signal });
        if (!res.ok) return;
        const body = (await res.json()) as { stuck?: unknown };
        if (!ctrl.signal.aborted && typeof body.stuck === "number") reportStuck(body.stuck);
      } catch {
        /* the next read tries again */
      }
    };
    void read();
    const timer = setInterval(() => void read(), STUCK_POLL_MS);
    document.addEventListener("visibilitychange", read);
    return () => {
      ctrl.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [enabled, viewerUrl]);
  return enabled ? value : 0;
}
