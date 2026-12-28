"use client";
// ============================================================
// AERIE — which mounted apps have finished loading
// Written by ServiceView, read by the rail. An app that is reloading,
// failed or was removed is not ready.
// ============================================================
import { useSyncExternalStore } from "react";

let ready: readonly string[] = [];
const NONE: readonly string[] = [];
const listeners = new Set<() => void>();

function set(next: readonly string[]) {
  ready = next;
  listeners.forEach((l) => l());
}

/** The app's page has loaded. Returns the cleanup for when that stops being true. */
export function markReady(id: string): () => void {
  set([...ready.filter((x) => x !== id), id]);
  return () => set(ready.filter((x) => x !== id));
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function useReadyApps(): readonly string[] {
  return useSyncExternalStore(subscribe, () => ready, () => NONE);
}
