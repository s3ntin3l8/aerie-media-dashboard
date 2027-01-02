"use client";
// ============================================================
// AERIE — the library's loaded titles, page by page
// An answer for a search, chip or order that is no longer asked
// for is dropped. Until the new one arrives the old list stays.
// ============================================================
import { useCallback, useEffect, useRef, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { apiUrl, type LibraryState } from "@/components/library/libraryUrl";
import { forgetPlace, placeFor } from "@/components/library/memory";
import type { LibraryEntry, LibraryPage } from "@/lib/media/libraryTypes";

/** Every page loaded so far; `page` is the last one. */
export type LibraryData = Pick<LibraryPage, "items" | "total" | "page" | "counts" | "genres" | "sources">;

export const entryKey = (e: LibraryEntry): string => `${e.kind}:${e.tmdbId ?? e.tvdbId}`;

async function readPage(url: string, signal: AbortSignal): Promise<LibraryPage> {
  const res = await fetch(url, { cache: "no-store", signal });
  const body = res.ok ? ((await res.json()) as LibraryPage) : null;
  if (!body || !Array.isArray(body.items)) throw new Error("unreadable");
  return body;
}

/** The later page's figures, its titles after those already there (the library may have shifted between). */
function joined(data: LibraryData, next: LibraryPage): LibraryData {
  const seen = new Set(data.items.map(entryKey));
  return { ...next, items: [...data.items, ...next.items.filter((e) => !seen.has(entryKey(e)))] };
}

/** Until `ready`, the order isn't known and nothing is read. */
export function useLibrary(state: LibraryState, viewer: string, ready = true) {
  const viewerUrl = useViewerUrl();
  const key = `${viewer} ${apiUrl(state, 1)}`;
  const [loaded, setLoaded] = useState<{ key: string; data: LibraryData } | null>(() => {
    const place = placeFor(key);
    return place ? { key, data: place.data } : null;
  });
  const [failed, setFailed] = useState<string>();
  const [moreFailed, setMoreFailed] = useState<string>();
  const [loadingMore, setLoadingMore] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const running = useRef<AbortController | null>(null);
  // What the effect below needs of the latest render, without running again for it.
  const latest = useRef({ state, loaded });
  useEffect(() => {
    latest.current = { state, loaded };
  });

  useEffect(() => {
    if (!ready) return;
    const ctrl = new AbortController();
    running.current = ctrl;
    const { state: asked, loaded: shown } = latest.current;
    // Coming back to a list: read again as many pages as it had, so that nothing moves.
    const pages = shown?.key === key ? shown.data.page : 1;
    forgetPlace();
    Promise.all(Array.from({ length: pages }, (_, i) => readPage(viewerUrl(apiUrl(asked, i + 1)), ctrl.signal))).then(
      ([first, ...rest]) => {
        if (ctrl.signal.aborted) return;
        setLoaded({ key, data: rest.reduce<LibraryData>(joined, first) });
        setFailed(undefined);
        setMoreFailed(undefined);
      },
      () => {
        if (!ctrl.signal.aborted) setFailed(key);
      },
    );
    return () => ctrl.abort();
  }, [key, attempt, ready, viewerUrl]);

  const current = loaded?.key === key;
  const data = loaded?.data ?? null;
  const busy = loadingMore === key;
  const hasMore = current && data !== null && data.items.length < data.total;

  const loadMore = useCallback(() => {
    const { state: asked, loaded: shown } = latest.current;
    const ctrl = running.current;
    if (!ctrl || shown?.key !== key || busy) return;
    setLoadingMore(key);
    setMoreFailed(undefined);
    readPage(viewerUrl(apiUrl(asked, shown.data.page + 1)), ctrl.signal).then(
      (next) => {
        if (ctrl.signal.aborted) return;
        // A page past the end adds nothing: then the total was old.
        setLoaded((now) => (now?.key === key ? { key, data: joined(now.data, next.items.length ? next : { ...next, total: now.data.items.length }) } : now));
        setLoadingMore(undefined);
      },
      () => {
        if (ctrl.signal.aborted) return;
        setLoadingMore(undefined);
        setMoreFailed(key);
      },
    );
  }, [key, busy, viewerUrl]);

  return {
    key,
    data,
    /** The list on screen is the one asked for. */
    current,
    /** Reading what was asked for failed, and there is nothing of it to show. */
    failed: failed === key && !current,
    retry: () => {
      setFailed(undefined);
      setAttempt((n) => n + 1);
    },
    hasMore,
    loadMore,
    loadingMore: busy,
    moreFailed: moreFailed === key,
  };
}
