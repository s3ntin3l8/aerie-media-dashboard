"use client";
// The complete queue from its own route: every 3 s while something is downloading, else every 12 s.
// It pauses while the tab is hidden, and a failed read keeps the last good answer.
import { useCallback, useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { reportStuck } from "@/components/downloads/useStuckCount";
import type { Downloads } from "@/lib/media/downloadTypes";

export const DOWNLOADS_ACTIVE_MS = 3_000;
export const DOWNLOADS_IDLE_MS = 12_000;

/** `enabled` false reads and returns nothing, for a page that shows the queue only to some. */
export function useDownloads(enabled = true): { data: Downloads | null; failed: boolean; reload: () => void } {
  const viewerUrl = useViewerUrl();
  const [data, setData] = useState<Downloads | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let busy = false;
    let active = false;
    const read = async () => {
      clearTimeout(timer);
      if (document.hidden || busy) return;
      busy = true;
      try {
        const res = await fetch(viewerUrl("/api/downloads"), { cache: "no-store", signal: ctrl.signal });
        const body = res.ok ? ((await res.json()) as Downloads) : null;
        if (ctrl.signal.aborted) return;
        if (!body || !Array.isArray(body.items)) throw new Error("unreadable");
        active = body.items.some((i) => i.state === "downloading");
        reportStuck(body.items.filter((i) => i.state === "attention").length);
        setData(body);
        setFailed(false);
      } catch {
        if (ctrl.signal.aborted) return;
        setFailed(true);
      } finally {
        busy = false;
      }
      clearTimeout(timer);
      timer = setTimeout(() => void read(), active ? DOWNLOADS_ACTIVE_MS : DOWNLOADS_IDLE_MS);
    };
    // Hidden: the running timer finds the tab hidden and stops. Shown again: read at once.
    const onVisible = () => void read();
    document.addEventListener("visibilitychange", onVisible);
    void read();
    return () => {
      ctrl.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [version, enabled, viewerUrl]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  // Also what was read before: the level may have been taken away since.
  return { data: enabled ? data : null, failed: enabled && failed, reload };
}
