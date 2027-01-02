"use client";
// ============================================================
// AERIE — one release search, asked about until it is done
// Leaving the dialog aborts the request and stops asking.
// ============================================================
import { useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import type { ReleaseSearch } from "@/lib/media/releaseTypes";

/** The server holds a request for 20 s; this only keeps a quick answer from spinning. */
export const ASK_AGAIN_MS = 1_000;

export function searchUrl(target: MonitorTarget): string {
  const q = new URLSearchParams(
    target.kind === "movie" ? { kind: "movie", id: String(target.tmdbId) } : { kind: "series", id: String(target.tvdbId), season: String(target.season) },
  );
  if (target.kind === "series" && target.episodes) q.set("episode", String(target.episodes[0]));
  return `/api/media/releases?${q}`;
}

export type SearchState = Exclude<ReleaseSearch, { status: "searching" }> | { status: "searching" };

const FAILED: SearchState = { status: "failed", message: "The search failed. Please try again." };

async function ask(url: string, signal: AbortSignal): Promise<ReleaseSearch> {
  const res = await fetch(url, { cache: "no-store", signal });
  const body = (await res.json().catch(() => null)) as ReleaseSearch | null;
  return body?.status ? body : (FAILED as ReleaseSearch);
}

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done);
  });

/** `attempt` starts a new search when it changes. */
export function useReleaseSearch(target: MonitorTarget, attempt: number): { state: SearchState; seconds: number; doneAt?: number } {
  const viewerUrl = useViewerUrl();
  const url = searchUrl(target);
  const key = `${attempt}:${url}`;
  const [answer, setAnswer] = useState<{ key: string; state: SearchState; doneAt?: number }>({ key, state: { status: "searching" } });
  const [clock, setClock] = useState({ key, seconds: 0 });
  const state: SearchState = answer.key === key ? answer.state : { status: "searching" };
  const searching = state.status === "searching";

  useEffect(() => {
    const ctrl = new AbortController();
    const run = async () => {
      let next = url;
      for (;;) {
        const body = await ask(viewerUrl(next), ctrl.signal);
        if (ctrl.signal.aborted) return;
        if (body.status !== "searching") return setAnswer({ key, state: body, doneAt: Date.now() });
        next = `/api/media/releases?searchId=${encodeURIComponent(body.searchId)}`;
        await pause(ASK_AGAIN_MS, ctrl.signal);
        if (ctrl.signal.aborted) return;
      }
    };
    run().catch(() => {
      if (!ctrl.signal.aborted) setAnswer({ key, state: FAILED });
    });
    return () => ctrl.abort();
  }, [url, key, viewerUrl]);

  useEffect(() => {
    if (!searching) return;
    const began = Date.now();
    const timer = setInterval(() => setClock({ key, seconds: Math.floor((Date.now() - began) / 1000) }), 1000);
    return () => clearInterval(timer);
  }, [searching, key]);

  return { state, seconds: clock.key === key ? clock.seconds : 0, doneAt: answer.key === key ? answer.doneAt : undefined };
}
