"use client";
// ============================================================
// AERIE — the searches of "Optimize files": one after another,
// with a pause between them. Leaving the page stops them; what was
// found stays while the page is open.
// ============================================================
import { useCallback, useEffect, useRef, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { targetKey, type FindTarget } from "@/components/space/findLink";
import type { CheckedRelease, CheckedSearch, ReplaceAbout } from "@/lib/media/checkedReleaseTypes";
import type { Release } from "@/lib/media/releaseTypes";

export const SEARCH_MAX = 10;
export const PAUSE_MS = 5_000;
/** The server holds an answer back while it waits; this only keeps a quick one from looping. */
const POLL_MS = 1_000;

export type Search = { target: FindTarget; about?: ReplaceAbout } & (
  | { status: "queued" | "searching" }
  | { status: "done"; searchId: string; releases: Release[]; checks: CheckedRelease[] }
  | { status: "failed" | "expired"; message: string }
);

/** Kept while the page is open, also over a change of tabs. */
const kept = new Map<string, Search>();
export const forgetSearches = () => kept.clear();

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });

function queryOf(target: FindTarget): string {
  const query = new URLSearchParams(
    target.kind === "movie"
      ? { kind: "movie", id: String(target.tmdbId) }
      : { kind: "series", id: String(target.tvdbId), season: String(target.season) },
  );
  query.set("check", "1");
  return query.toString();
}

async function search(target: FindTarget, viewerUrl: (url: string) => string, signal: AbortSignal, seen: (about: ReplaceAbout) => void): Promise<Search> {
  let about: ReplaceAbout | undefined;
  let query = queryOf(target);
  for (;;) {
    const res = await fetch(viewerUrl(`/api/media/releases?${query}`), { cache: "no-store", signal });
    const body = (await res.json()) as Partial<CheckedSearch> & { message?: string };
    if (body.about) seen((about = body.about));
    if (body.status === "searching" && body.searchId) {
      query = `searchId=${encodeURIComponent(body.searchId)}&check=1`;
      await pause(POLL_MS, signal);
      if (signal.aborted) throw new DOMException("stopped", "AbortError");
      continue;
    }
    if (body.status === "done" && body.searchId && body.releases && body.checks) {
      return { target, about, status: "done", searchId: body.searchId, releases: body.releases, checks: body.checks };
    }
    const status = body.status === "expired" ? "expired" : "failed";
    return { target, about, status, message: body.message ?? "The search failed. Please try again." };
  }
}

export function useReleaseSearches() {
  const viewerUrl = useViewerUrl();
  const [searches, setSearches] = useState<Record<string, Search>>(() => Object.fromEntries(kept));
  const [batch, setBatch] = useState<{ done: number; total: number } | null>(null);
  const queue = useRef<FindTarget[]>([]);
  /** Set while the queue is being worked through. */
  const run = useRef<AbortController | null>(null);
  const current = useRef<string | null>(null);

  const put = useCallback((key: string, next: Search | null) => {
    if (next?.status === "done" || next?.status === "failed" || next?.status === "expired") kept.set(key, next);
    else kept.delete(key);
    setSearches((all) => {
      const rest = { ...all };
      if (next) rest[key] = next;
      else delete rest[key];
      return rest;
    });
  }, []);

  const work = useCallback(async () => {
    if (run.current) return;
    const ctrl = (run.current = new AbortController());
    let first = true;
    while (queue.current.length > 0 && !ctrl.signal.aborted) {
      if (!first) await pause(PAUSE_MS, ctrl.signal);
      if (ctrl.signal.aborted) break;
      first = false;
      const target = queue.current.shift()!;
      const key = (current.current = targetKey(target));
      put(key, { target, status: "searching" });
      let result: Search;
      try {
        result = await search(target, viewerUrl, ctrl.signal, (about) => {
          if (!ctrl.signal.aborted) put(key, { target, about, status: "searching" });
        });
      } catch {
        result = { target, status: "failed", message: "No answer came back. Please try again." };
      }
      if (ctrl.signal.aborted) break;
      current.current = null;
      put(key, result);
      setBatch((b) => b && { ...b, done: b.done + 1 });
    }
    // Stopped: whoever stopped it has cleared up.
    if (run.current === ctrl) {
      run.current = null;
      setBatch(null);
    }
  }, [put, viewerUrl]);

  const stop = useCallback(() => {
    run.current?.abort();
    run.current = null;
    const dropped = [...(current.current ? [current.current] : []), ...queue.current.map(targetKey)];
    queue.current = [];
    current.current = null;
    dropped.forEach((key) => put(key, null));
    setBatch(null);
  }, [put]);

  /** Returns the targets that didn't fit. */
  const enqueue = useCallback(
    (targets: FindTarget[]) => {
      const left: FindTarget[] = [];
      const waiting = () => queue.current.length + (current.current ? 1 : 0);
      for (const target of targets) {
        const key = targetKey(target);
        if (current.current === key || queue.current.some((t) => targetKey(t) === key)) continue;
        if (waiting() >= SEARCH_MAX) {
          left.push(target);
          continue;
        }
        queue.current.push(target);
        put(key, { target, status: "queued" });
        setBatch((b) => (b ? { ...b, total: b.total + 1 } : { done: 0, total: 1 }));
      }
      void work();
      return left;
    },
    [put, work],
  );

  useEffect(
    () => () => {
      stop();
      // The address has changed by now when the page was left, not only the tab.
      setTimeout(() => {
        if (window.location.pathname !== "/library/space") forgetSearches();
      });
    },
    [stop],
  );

  return { searches, batch, enqueue, stop, put };
}
