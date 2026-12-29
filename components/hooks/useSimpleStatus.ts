"use client";
// ============================================================
// AERIE — the simple status, read from its own route
// ============================================================
import { useEffect, useState } from "react";
import { cantCheck, type SimpleStatus } from "@/lib/simpleStatus";

const POLL_MS = 60_000;

/** Null until the first answer. A failed read says "can't check", never the last good answer. */
export function useSimpleStatus(url: string, enabled: boolean, initial: SimpleStatus | null = null): SimpleStatus | null {
  const [read, setRead] = useState<{ url: string; status: SimpleStatus } | null>(initial && { url, status: initial });
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    const load = () => {
      if (document.hidden) return;
      fetch(url, { cache: "no-store", signal: ctrl.signal })
        .then(async (res) => {
          if (!res.ok) throw new Error(String(res.status));
          setRead({ url, status: (await res.json()) as SimpleStatus });
        })
        .catch(() => {
          if (ctrl.signal.aborted) return;
          // The announcements stay: a failed read says nothing about them.
          setRead((last) => ({
            url,
            status: { ...cantCheck(new Date().toISOString()), notices: last?.url === url ? last.status.notices : undefined },
          }));
        });
    };
    load();
    const timer = setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      ctrl.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [url, enabled]);
  // An answer read for another view (a preview just switched) is not shown.
  return enabled && read?.url === url ? read.status : null;
}
