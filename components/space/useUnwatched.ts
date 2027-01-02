"use client";
// Reads GET /api/library/unwatched, page by page. `reload` reads every page shown again.
import { useCallback, useEffect, useRef, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { titleKey, type UnwatchedPage, type UnwatchedTitle } from "@/lib/media/unwatchedTypes";

async function read(url: string, signal: AbortSignal): Promise<UnwatchedPage> {
  const res = await fetch(url, { cache: "no-store", signal });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as UnwatchedPage;
}

interface State {
  /** The newest page's counts and notes; null until the first answer. */
  data: UnwatchedPage | null;
  items: UnwatchedTitle[];
  pages: number;
  failed: boolean;
  busy: boolean;
}

const unique = (items: UnwatchedTitle[]) => [...new Map(items.map((t) => [titleKey(t), t])).values()];

/** `onReload` gets the list after it was read again, so that a selection can drop what has gone. */
export function useUnwatched(onReload: (items: UnwatchedTitle[]) => void) {
  const viewerUrl = useViewerUrl();
  const [state, setState] = useState<State>({ data: null, items: [], pages: 0, failed: false, busy: true });
  const running = useRef<AbortController | null>(null);
  const reloaded = useRef(onReload);
  useEffect(() => {
    reloaded.current = onReload;
  });

  const load = useCallback(async (from: number, to: number, keep: UnwatchedTitle[], isReload: boolean) => {
    running.current?.abort();
    const ctrl = new AbortController();
    running.current = ctrl;
    setState((s) => ({ ...s, busy: true, failed: false }));
    try {
      let items = keep;
      let data: UnwatchedPage | null = null;
      for (let page = from; page <= to; page++) {
        data = await read(viewerUrl(`/api/library/unwatched?page=${page}`), ctrl.signal);
        items = unique([...items, ...data.items]);
      }
      if (ctrl.signal.aborted) return;
      setState({ data, items, pages: to, failed: false, busy: false });
      if (isReload) reloaded.current(items);
    } catch {
      // After a removal an old list would name titles that are gone, so it isn't kept.
      if (!ctrl.signal.aborted) setState((s) => ({ ...(isReload ? { data: null, items: [], pages: 0 } : s), failed: true, busy: false }));
    }
  }, [viewerUrl]);

  useEffect(() => {
    void load(1, 1, [], false);
    return () => running.current?.abort();
  }, [load]);

  return {
    ...state,
    more: () => void load(state.pages + 1, state.pages + 1, state.items, false),
    reload: () => void load(1, Math.max(1, state.pages), [], true),
  };
}
