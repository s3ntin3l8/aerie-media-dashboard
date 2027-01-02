"use client";
// ============================================================
// AERIE — a list of titles read a page at a time
// ============================================================
import { useCallback, useEffect, useRef, useState } from "react";
import { titleKey } from "@/lib/discoverView";
import type { TitlePage } from "@/lib/discoverBrowse";

interface State extends TitlePage {
  url: string;
  failed: boolean;
}

async function read(url: string, page: number, signal: AbortSignal): Promise<TitlePage> {
  const res = await fetch(`${url}&page=${page}`, { cache: "no-store", signal });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as TitlePage;
}

/** `url` has a query already. `failed` with no items: nothing could be read at all. */
export function usePages(url: string) {
  const [state, setState] = useState<State>();
  const [busy, setBusy] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const aborter = useRef<AbortController>(undefined);

  useEffect(() => {
    const ctrl = new AbortController();
    aborter.current = ctrl;
    read(url, 1, ctrl.signal)
      .then((found) => setState({ ...found, url, failed: false }))
      .catch(() => {
        if (!ctrl.signal.aborted) setState({ url, results: [], page: 1, totalPages: 1, failed: true });
      });
    return () => ctrl.abort();
  }, [url]);

  const current = state?.url === url ? state : undefined;

  const more = useCallback(async () => {
    const signal = aborter.current?.signal;
    if (!current || !signal) return;
    setBusy(true);
    setMoreFailed(false);
    try {
      const next = await read(url, current.page + 1, signal);
      const seen = new Set(current.results.map(titleKey));
      setState({ ...next, url, failed: false, results: [...current.results, ...next.results.filter((item) => !seen.has(titleKey(item)))] });
    } catch {
      if (!signal.aborted) setMoreFailed(true);
    }
    setBusy(false);
  }, [current, url]);

  return {
    items: current?.results ?? [],
    loading: !current,
    failed: current?.failed ?? false,
    hasMore: !!current && !current.failed && current.page < current.totalPages,
    busy,
    moreFailed,
    more,
  };
}
