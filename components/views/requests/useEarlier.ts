"use client";
// Earlier requests from their route, a page at a time. Not polled: they are settled.
import { useCallback, useEffect, useRef, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import type { EarlierList, EarlierQuery } from "@/lib/media/earlierTypes";

const UNREAD: EarlierList = { items: [], ok: false, linked: true };

async function read({ everyone, person, title, status, from, removedFrom }: EarlierQuery, viewerUrl: (url: string) => string, signal: AbortSignal): Promise<EarlierList> {
  const params = new URLSearchParams();
  if (everyone) params.set("scope", "all");
  if (person) params.set("person", String(person));
  if (title) params.set("title", title);
  if (status) params.set("status", status);
  if (from) params.set("from", String(from));
  if (removedFrom) params.set("removedFrom", String(removedFrom));
  try {
    const res = await fetch(viewerUrl(`/api/requests/earlier?${params}`), { cache: "no-store", signal });
    return res.ok ? ((await res.json()) as EarlierList) : UNREAD;
  } catch {
    return UNREAD;
  }
}

export interface Earlier {
  /** null until the first answer to what is asked for now. */
  data: EarlierList | null;
  busy: boolean;
  /** Reading on failed; the list so far stays. */
  failed: boolean;
  more: () => void;
  /** Take out a request that was removed. */
  drop: (id: string) => void;
}

export function useEarlier(enabled: boolean, { everyone, person, title, status }: EarlierQuery): Earlier {
  const viewerUrl = useViewerUrl();
  const key = `${everyone}|${person ?? ""}|${status ?? ""}|${title ?? ""}`;
  const [state, setState] = useState<{ key: string; data: EarlierList; busy: boolean; failed: boolean } | null>(null);
  const ctrl = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const own = new AbortController();
    ctrl.current = own;
    void read({ everyone, person, title, status }, viewerUrl, own.signal).then((data) => {
      if (!own.signal.aborted) setState({ key, data, busy: false, failed: false });
    });
    return () => own.abort();
  }, [enabled, key, everyone, person, title, status, viewerUrl]);

  const current = enabled && state?.key === key ? state : null;

  const more = useCallback(() => {
    const signal = ctrl.current?.signal;
    if (!current || current.busy || current.data.next === undefined || !signal) return;
    const { next: from, nextRemoved: removedFrom } = current.data;
    setState({ ...current, busy: true, failed: false });
    void read({ everyone, person, title, status, from, removedFrom }, viewerUrl, signal).then((page) => {
      if (signal.aborted) return;
      setState((old) => {
        if (!old || old.key !== key) return old;
        if (!page.ok) return { ...old, busy: false, failed: true };
        // A request made meanwhile shifts the pages, so one may come twice.
        const seen = new Set(old.data.items.map((r) => r.id));
        const items = [...old.data.items, ...page.items.filter((r) => !seen.has(r.id))];
        return { key, busy: false, failed: false, data: { ...old.data, items, next: page.next, nextRemoved: page.nextRemoved, uncertain: old.data.uncertain || page.uncertain } };
      });
    });
  }, [current, everyone, person, title, status, key, viewerUrl]);

  const drop = useCallback((id: string) => {
    setState((old) => {
      if (!old || !old.data.items.some((r) => r.id === id)) return old;
      // One fewer before the place to read on from, or "Show more" would pass one over.
      const next = old.data.next === undefined ? undefined : Math.max(0, old.data.next - 1);
      return { ...old, data: { ...old.data, items: old.data.items.filter((r) => r.id !== id), next } };
    });
  }, []);

  return { data: current?.data ?? null, busy: current?.busy ?? false, failed: current?.failed ?? false, more, drop };
}
