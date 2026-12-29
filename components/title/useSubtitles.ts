"use client";
// ============================================================
// AERIE — subtitles of a movie or season, read once however many
// rows ask, and again every few seconds while a search runs.
// ============================================================
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import type { SubtitleData } from "@/lib/media/subtitleTypes";

const POLL_MS = 3_000;

interface Store {
  data: SubtitleData | null;
  listeners: Set<() => void>;
  timer?: ReturnType<typeof setTimeout>;
  reading: boolean;
  again: boolean;
}

const stores = new Map<string, Store>();

async function read(url: string, store: Store): Promise<void> {
  if (store.reading) {
    store.again = true;
    return;
  }
  store.reading = true;
  clearTimeout(store.timer);
  let next: SubtitleData | null = null;
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (res.ok) next = (await res.json()) as SubtitleData;
  } catch {
    /* handled below */
  }
  store.reading = false;
  if (stores.get(url) !== store) return;
  // A failed re-read keeps what is there.
  store.data = next ?? store.data ?? { configured: true, ok: false, items: [], searches: [] };
  store.listeners.forEach((l) => l());
  if (store.again) {
    store.again = false;
    void read(url, store);
  } else if (store.data.searches.some((s) => s.state === "searching")) {
    store.timer = setTimeout(() => void read(url, store), POLL_MS);
  }
}

export function reloadSubtitles(url: string): Promise<void> {
  const store = stores.get(url);
  return store ? read(url, store) : Promise.resolve();
}

/** `version` changes when the title is read again; the subtitles are too. */
export function useSubtitles(url: string, version: number): SubtitleData | null {
  const subscribe = useCallback(
    (listener: () => void) => {
      let store = stores.get(url);
      if (!store) {
        store = { data: null, listeners: new Set(), reading: false, again: false };
        stores.set(url, store);
        void read(url, store);
      }
      const held = store;
      held.listeners.add(listener);
      return () => {
        held.listeners.delete(listener);
        if (held.listeners.size > 0) return;
        clearTimeout(held.timer);
        stores.delete(url);
      };
    },
    [url],
  );
  const data = useSyncExternalStore(
    subscribe,
    () => stores.get(url)?.data ?? null,
    () => null,
  );
  const seen = useRef(version);
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    void reloadSubtitles(url);
  }, [url, version]);
  return data;
}
