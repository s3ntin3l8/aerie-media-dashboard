"use client";
// ============================================================
// AERIE — which app loads in advance next, and when
// ------------------------------------------------------------
// One app at a time. The first starts PRELOAD_DELAY_MS after the page
// finished loading, each one only when the browser is idle, and the next
// when the one before has loaded or PRELOAD_TIMEOUT_MS passed. An app the
// person opens before it has loaded goes first: the queue waits for it.
// The conditions are checked before every app. Which apps wait is the
// caller's business.
// ============================================================
import { useCallback, useEffect, useRef, useState } from "react";

/** Pause between the page having loaded and the first app. */
export const PRELOAD_DELAY_MS = 5_000;
/** How long the queue waits for an app's `load` event before moving on. */
export const PRELOAD_TIMEOUT_MS = 15_000;
/** Stands in for requestIdleCallback where it is missing (Safari). */
export const PRELOAD_IDLE_FALLBACK_MS = 200;

type Connection = EventTarget & { saveData?: boolean };
const connection = () => (navigator as Navigator & { connection?: Connection }).connection;

const allowed = () => !document.hidden && !connection()?.saveData;

/** Runs `fn` when the browser is idle. Returns the cancel. */
function whenIdle(fn: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const handle = window.requestIdleCallback(() => fn());
    return () => window.cancelIdleCallback(handle);
  }
  const t = setTimeout(fn, PRELOAD_IDLE_FALLBACK_MS);
  return () => clearTimeout(t);
}

export function usePreloadQueue({
  enabled,
  openId,
  pinned,
  waiting,
  start,
}: {
  /** the setting is on and this is not a phone */
  enabled: boolean;
  /** the app on screen */
  openId: string | null;
  /** every app that loading in advance is about, in the order of the rail */
  pinned: string[];
  /** those of them that are still to be loaded, same order */
  waiting: string[];
  /** mounts an app, hidden */
  start: (id: string) => void;
}): { onLoaded: (id: string) => void } {
  const [warm, setWarm] = useState(false);
  /** the app the queue is waiting for; a new object starts its time limit over */
  const [current, setCurrent] = useState<{ id: string } | null>(null);
  /** bumped when a condition may have changed */
  const [wake, setWake] = useState(0);
  const loaded = useRef(new Set<string>());
  const latest = useRef({ pinned, waiting, start });
  useEffect(() => {
    latest.current = { pinned, waiting, start };
  });

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const arm = () => {
      t = setTimeout(() => setWarm(true), PRELOAD_DELAY_MS);
    };
    if (document.readyState === "complete") arm();
    else window.addEventListener("load", arm, { once: true });
    return () => {
      window.removeEventListener("load", arm);
      clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    const check = () => setWake((n) => n + 1);
    const net = connection();
    document.addEventListener("visibilitychange", check);
    net?.addEventListener?.("change", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      net?.removeEventListener?.("change", check);
    };
  }, []);

  // The opened app moves to the front.
  useEffect(() => {
    if (openId && latest.current.pinned.includes(openId) && !loaded.current.has(openId)) setCurrent({ id: openId });
  }, [openId]);

  useEffect(() => {
    if (!current) return;
    const t = setTimeout(() => setCurrent(null), PRELOAD_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [current]);

  const waitingKey = waiting.join("\n");
  useEffect(() => {
    if (!enabled || !warm || current || !waitingKey || !allowed()) return;
    return whenIdle(() => {
      const id = latest.current.waiting[0];
      if (!id || !allowed()) return;
      latest.current.start(id);
      setCurrent({ id });
    });
  }, [enabled, warm, current, waitingKey, wake]);

  const onLoaded = useCallback((id: string) => {
    loaded.current.add(id);
    setCurrent((c) => (c?.id === id ? null : c));
  }, []);

  return { onLoaded };
}
