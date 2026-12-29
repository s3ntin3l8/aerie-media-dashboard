"use client";
// ============================================================
// AERIE — announcements, read from their own route
// ============================================================
import { useCallback, useEffect, useState } from "react";
import type { Announcement } from "@/lib/announcements";

const POLL_MS = 60_000;

/** Empty until it arrives. A failed read keeps what is there; `reload` reads it again. */
export function useAnnouncements(): { items: Announcement[]; reload: () => void } {
  const [items, setItems] = useState<Announcement[]>([]);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    const load = () => {
      if (document.hidden) return;
      fetch("/api/announcements", { cache: "no-store", signal: ctrl.signal })
        .then(async (res) => {
          const body: unknown = res.ok ? await res.json() : null;
          if (Array.isArray(body)) setItems(body as Announcement[]);
        })
        .catch(() => {
          /* aborted or offline: keep what is there */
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
  }, [version]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { items, reload };
}
