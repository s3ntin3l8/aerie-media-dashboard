"use client";
// ============================================================
// AERIE — the searches started from a title's page
// Kept for the whole page, so closing a season doesn't lose one.
// Asked every 2 seconds, not while the tab is hidden, for at most
// 5 minutes.
// ============================================================
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { startSearch } from "@/app/(portal)/library/actions";
import { useMessage } from "@/components/portal/MessageProvider";
import { FINAL_STATUSES, type MonitorTarget, type SearchStatus } from "@/lib/media/monitorTypes";

export const SEARCH_POLL_MS = 2_000;
export const SEARCH_LIMIT_MS = 5 * 60_000;

export const SEARCH_TEXT = {
  started: "A download started.",
  nothing: "Nothing better was found.",
  done: "The search is done.",
  failed: "The search failed.",
  long: "Still searching. Look again later.",
};

export interface SearchRun {
  busy: boolean;
  /** How it went. */
  note?: string;
}

interface Searches {
  run: (target: MonitorTarget) => SearchRun | undefined;
  start: (target: MonitorTarget) => void;
}

const SearchContext = createContext<Searches | null>(null);

export function useSearches(): Searches {
  const value = useContext(SearchContext);
  if (!value) throw new Error("useSearches must be used within a SearchProvider");
  return value;
}

const keyOf = (t: MonitorTarget) =>
  t.kind === "movie" ? `movie:${t.tmdbId}` : `series:${t.tvdbId}:${t.season ?? ""}:${t.episodes?.join(",") ?? ""}`;

/** Resolves after `ms`, and then only while the tab is shown; rejects when the page closes. */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    // Closed during a request: a listener added now would never be told.
    if (signal.aborted) return reject(new Error("closed"));
    const stop = () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible);
      reject(new Error("closed"));
    };
    const done = () => {
      signal.removeEventListener("abort", stop);
      resolve();
    };
    const visible = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", visible);
      done();
    };
    const timer = setTimeout(() => {
      if (document.hidden) document.addEventListener("visibilitychange", visible);
      else done();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}

async function follow(service: string, commandId: number, viewerUrl: (url: string) => string, signal: AbortSignal): Promise<string> {
  const until = Date.now() + SEARCH_LIMIT_MS;
  let empty = false;
  for (;;) {
    await pause(SEARCH_POLL_MS, signal);
    const res = await fetch(viewerUrl(`/api/media/command?service=${encodeURIComponent(service)}&id=${commandId}`), { cache: "no-store", signal }).catch(() => null);
    // The search can't be asked about any more.
    if (res && (res.status === 403 || res.status === 404)) return SEARCH_TEXT.long;
    const body = res?.ok ? ((await res.json().catch(() => null)) as SearchStatus | null) : null;
    if (body && FINAL_STATUSES.includes(body.status)) {
      if (body.status !== "completed") return [SEARCH_TEXT.failed, body.message].filter(Boolean).join(" ");
      if (body.started) return SEARCH_TEXT.started;
      if (body.started === undefined) return SEARCH_TEXT.done;
      // The queue can lag behind the search by a moment: look once more.
      if (empty) return SEARCH_TEXT.nothing;
      empty = true;
    }
    if (Date.now() >= until) return empty ? SEARCH_TEXT.nothing : SEARCH_TEXT.long;
  }
}

export function SearchProvider({ refresh, children }: { refresh: () => void; children: React.ReactNode }) {
  const viewerUrl = useViewerUrl();
  const [runs, setRuns] = useState<Record<string, SearchRun>>({});
  const { show } = useMessage();
  const running = useRef(new Set<string>());
  const closed = useRef<AbortController>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    closed.current = ctrl;
    return () => ctrl.abort();
  }, []);

  const start = async (target: MonitorTarget) => {
    const key = keyOf(target);
    if (running.current.has(key)) return;
    running.current.add(key);
    const signal = closed.current!.signal;
    const set = (run: SearchRun) => setRuns((all) => ({ ...all, [key]: run }));
    set({ busy: true });
    try {
      const begun = await startSearch(target).catch(() => ({ ok: false as const, message: "The search couldn't be started. Please try again." }));
      if (signal.aborted) return;
      if (!begun.ok) {
        set({ busy: false });
        show({ text: begun.message, tone: "failed" });
        return;
      }
      const note = await follow(begun.service, begun.commandId, viewerUrl, signal);
      set({ busy: false, note });
      refresh();
    } catch {
      // The page closed.
    } finally {
      running.current.delete(key);
    }
  };

  return (
    <SearchContext.Provider value={{ run: (t) => runs[keyOf(t)], start: (t) => void start(t) }}>
      {children}
    </SearchContext.Provider>
  );
}
