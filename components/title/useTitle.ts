"use client";
// ============================================================
// AERIE — one title, kept current
// Every 5 seconds while it downloads, otherwise every 30, and
// not at all while the tab is hidden.
// ============================================================
import { useCallback, useEffect, useRef, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import type { TitleDetail, TitleKind } from "@/lib/media/titleTypes";

export const POLL_DOWNLOADING_MS = 5_000;
export const POLL_MS = 30_000;

export interface TitleData {
  title: TitleDetail | null;
  /** "gone": there is no such title. "error": it could not be read, and nothing was before. */
  status: "loading" | "ready" | "gone" | "error";
  /** Read it again now, e.g. after changing something. */
  refresh: () => void;
  /** Counts the answers, so anything read beside the title can follow it. */
  version: number;
}

export function useTitle(kind: TitleKind, id: number): TitleData {
  const viewerUrl = useViewerUrl();
  const [state, setState] = useState<{ title: TitleDetail | null; status: TitleData["status"]; version: number }>({
    title: null,
    status: "loading",
    version: 0,
  });
  const reload = useRef<() => void>(() => {});

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ctrl: AbortController | undefined;
    let delay = POLL_MS;

    const read = async () => {
      clearTimeout(timer);
      ctrl?.abort();
      const own = (ctrl = new AbortController());
      try {
        const res = await fetch(viewerUrl(`/api/media/${kind}/${id}`), { cache: "no-store", signal: own.signal });
        if (res.status === 404 || res.status === 403) {
          setState((s) => ({ title: null, status: "gone", version: s.version + 1 }));
        } else if (res.ok) {
          const title = (await res.json()) as TitleDetail;
          delay = title.library?.state === "downloading" ? POLL_DOWNLOADING_MS : POLL_MS;
          setState((s) => ({ title, status: "ready", version: s.version + 1 }));
        } else {
          setState((s) => (s.title ? s : { ...s, status: "error" }));
        }
      } catch {
        if (own.signal.aborted) return;
        setState((s) => (s.title ? s : { ...s, status: "error" }));
      }
      if (!own.signal.aborted && !document.hidden) timer = setTimeout(() => void read(), delay);
    };

    const onVisible = () => {
      if (document.hidden) clearTimeout(timer);
      else void read();
    };
    reload.current = () => void read();
    void read();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      clearTimeout(timer);
      ctrl?.abort();
    };
  }, [kind, id, viewerUrl]);

  const refresh = useCallback(() => reload.current(), []);
  return { ...state, refresh };
}
