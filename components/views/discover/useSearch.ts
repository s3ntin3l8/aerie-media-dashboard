"use client";
// ============================================================
// AERIE — the search on Discover: the text (kept in ?q=) and its results
// ============================================================
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import type { DiscoverItem } from "@/lib/types";

export const SEARCH_WAIT_MS = 250;

const fromUrl = () => new URLSearchParams(window.location.search).get("q") ?? "";

/** The search text, restored from the URL and written back to it without new history entries. */
export function useSearchQuery(): [string, (q: string) => void] {
  const urlQ = useSearchParams()?.get("q") ?? "";
  const [query, setQuery] = useState(urlQ);
  const written = useRef(urlQ);
  // A link or the back button changed the address. The live one counts: `urlQ` can lag behind typing.
  useEffect(() => {
    const live = fromUrl();
    if (live === written.current) return;
    written.current = live;
    setQuery(live);
  }, [urlQ]);
  const set = useCallback((q: string) => {
    written.current = q;
    setQuery(q);
    const url = new URL(window.location.href);
    if (q) url.searchParams.set("q", q);
    else url.searchParams.delete("q");
    window.history.replaceState(null, "", url);
  }, []);
  return [query, set];
}

export interface Search {
  /** the answer to the latest finished search; kept while the next one runs */
  items: DiscoverItem[];
  /** what `items` or `failed` answer */
  answered: string;
  loading: boolean;
  failed: boolean;
  /** search now, without waiting */
  now: () => void;
}

/** Waits for typing to pause; an answer to an older text is dropped. */
export function useSearch(query: string): Search {
  const viewerUrl = useViewerUrl();
  const q = query.trim();
  const [answer, setAnswer] = useState<{ q: string; attempt: number; items: DiscoverItem[]; failed: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const tried = useRef(0);
  useEffect(() => {
    const wait = attempt === tried.current ? SEARCH_WAIT_MS : 0;
    tried.current = attempt;
    if (!q) return;
    const ctrl = new AbortController();
    const done = (items: DiscoverItem[], failed: boolean) => {
      if (!ctrl.signal.aborted) setAnswer({ q, attempt, items, failed });
    };
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(viewerUrl(`/api/discover?q=${encodeURIComponent(q)}`), { signal: ctrl.signal, cache: "no-store" });
        const body: unknown = res.ok ? await res.json() : null;
        done(Array.isArray(body) ? (body as DiscoverItem[]) : [], !Array.isArray(body));
      } catch {
        done([], true);
      }
    }, wait);
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [q, attempt, viewerUrl]);
  const now = useCallback(() => setAttempt((a) => a + 1), []);
  const current = q ? answer : null;
  const loading = q !== "" && (current?.q !== q || current.attempt !== attempt);
  return {
    items: current?.items ?? [],
    answered: current?.q ?? "",
    loading,
    failed: current?.failed ?? false,
    now,
  };
}
