"use client";
// ============================================================
// AERIE — "Load pinned apps in advance", a setting of this device
// Off by default, and off on the server and while hydrating. Without
// storage (private mode, blocked) it holds until the page is reloaded.
// ============================================================
import { useSyncExternalStore } from "react";

export const PRELOAD_KEY = "aerie.preloadApps";

const listeners = new Set<() => void>();
/** Only set while storage refuses to take the value. */
let unsaved: boolean | null = null;

function read(): boolean {
  if (unsaved !== null) return unsaved;
  try {
    return localStorage.getItem(PRELOAD_KEY) === "1";
  } catch {
    return false;
  }
}

export function setPreloadApps(on: boolean): void {
  try {
    localStorage.setItem(PRELOAD_KEY, on ? "1" : "0");
    unsaved = null;
  } catch {
    unsaved = on;
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab changed it.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function usePreloadApps(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}
