"use client";
// The two lists of "Optimize files": the large files, and what is being or was replaced.
import { useCallback, useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import type { LargeItem, LargePage } from "@/lib/media/largeTypes";
import type { LibraryKind } from "@/lib/media/libraryTypes";
import type { ReplacementList, ReplacementView } from "@/lib/media/replacementTypes";

const POLL_MS = 10_000;

const idOf = (item: LargeItem) => (item.kind === "movie" ? item.tmdbId : item.tvdbId);

export const isRunning = (item: ReplacementView) => item.state === "downloading" || item.state === "importing";

/** `changed` reads the large files again too: what was being replaced has left that list, or come back. */
export function useReplacements(onSettled: () => void) {
  const viewerUrl = useViewerUrl();
  const [items, setItems] = useState<ReplacementView[]>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wasRunning = false;
    const load = async () => {
      let again = wasRunning;
      if (!document.hidden) {
        try {
          const res = await fetch(viewerUrl("/api/library/replacements"), { cache: "no-store", signal: ctrl.signal });
          if (res.ok) {
            const { items: next = [] } = (await res.json()) as Partial<ReplacementList>;
            setItems(next);
            again = next.some(isRunning);
            if (wasRunning && !again) onSettled();
            wasRunning = again;
          }
        } catch {
          // Offline, or the page was left: keep what is shown.
        }
      }
      if (again && !ctrl.signal.aborted) timer = setTimeout(load, POLL_MS);
    };
    void load();
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [attempt, onSettled, viewerUrl]);

  return { items, reload: useCallback(() => setAttempt((n) => n + 1), []) };
}

export interface LargeList {
  /** Null until it was read once; `failed` when it couldn't be. */
  page: LargePage | null;
  items: LargeItem[];
  failed: boolean;
  loading: boolean;
  more: () => void;
  reload: () => void;
}

/** Nothing is read until the filter is known. */
export function useLargeFiles(filter: { kind: LibraryKind; minGb: number } | null): LargeList {
  const viewerUrl = useViewerUrl();
  const [read, setRead] = useState<{ key: string; page: LargePage | null; items: LargeItem[]; failed: boolean } | null>(null);
  const [asked, setAsked] = useState({ key: "", pages: 1 });
  const [attempt, setAttempt] = useState(0);
  const key = filter ? `${filter.kind}:${filter.minGb}` : "";
  const pages = asked.key === key ? asked.pages : 1;
  const request = `${key}:${pages}:${attempt}`;
  const [settled, setSettled] = useState("");

  useEffect(() => {
    if (!key) return;
    const ctrl = new AbortController();
    const [kind, minGb] = key.split(":");
    void (async () => {
      try {
        let last: LargePage | undefined;
        const items: LargeItem[] = [];
        for (let page = 1; page <= pages; page++) {
          const res = await fetch(viewerUrl(`/api/library/large?kind=${kind}&minGb=${minGb}&page=${page}`), { cache: "no-store", signal: ctrl.signal });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          last = (await res.json()) as LargePage;
          // The library can change between two pages.
          items.push(...last.items.filter((next) => !items.some((have) => idOf(have) === idOf(next))));
        }
        setRead({ key, page: last!, items, failed: !last!.ok });
      } catch {
        if (ctrl.signal.aborted) return;
        // What was shown stays; a first read that failed says so.
        setRead((was) => (was?.key === key && was.page ? was : { key, page: null, items: [], failed: true }));
      }
      setSettled(`${key}:${pages}:${attempt}`);
    })();
    return () => ctrl.abort();
  }, [key, pages, attempt, viewerUrl]);

  const own = read?.key === key ? read : null;
  return {
    page: own?.page ?? null,
    items: own?.items ?? [],
    failed: own?.failed ?? false,
    loading: !key || !own || settled !== request,
    more: useCallback(() => setAsked({ key, pages: pages + 1 }), [key, pages]),
    reload: useCallback(() => setAttempt((n) => n + 1), []),
  };
}
