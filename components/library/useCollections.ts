"use client";
// The film series from /api/library/collections: for the chip's number, and for the tiles when they are shown.
import { useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { leftCollections } from "@/components/library/memory";
import type { CollectionList } from "@/lib/media/collectionTypes";

export function useCollections(q: string, viewer: string) {
  const viewerUrl = useViewerUrl();
  const key = `${viewer} ${q.trim()}`;
  // Coming back: what was shown is there at once, so that the place can be restored.
  const [loaded, setLoaded] = useState<{ key: string; data: CollectionList } | null>(() => {
    const left = leftCollections();
    return left?.key === key ? left : null;
  });
  const [failed, setFailed] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    const query = q.trim();
    fetch(viewerUrl(`/api/library/collections${query ? `?q=${encodeURIComponent(query)}` : ""}`), { cache: "no-store", signal: ctrl.signal })
      .then(async (res) => {
        const data = res.ok ? ((await res.json()) as CollectionList) : null;
        if (!data || typeof data.configured !== "boolean" || !Array.isArray(data.items)) throw new Error("unreadable");
        if (ctrl.signal.aborted) return;
        setLoaded({ key, data });
        setFailed(undefined);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(key);
      });
    return () => ctrl.abort();
  }, [key, q, attempt, viewerUrl]);

  const current = loaded?.key === key;
  return {
    key,
    data: loaded?.data ?? null,
    current,
    failed: failed === key && !current,
    retry: () => {
      setFailed(undefined);
      setAttempt((n) => n + 1);
    },
  };
}
