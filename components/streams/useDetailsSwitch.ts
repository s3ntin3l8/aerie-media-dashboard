"use client";
// ============================================================
// AERIE — "Technical details" under every stream, a setting of this device
// Off on the server and while hydrating. Without storage (private mode,
// blocked) it holds until the page is reloaded.
// ============================================================
import { useSyncExternalStore } from "react";

export const DETAILS_KEY = "aerie.streamDetails";

const listeners = new Set<() => void>();
/** Only set while storage refuses to take the value. */
let unsaved: boolean | null = null;

function read(): boolean {
  if (unsaved !== null) return unsaved;
  try {
    return localStorage.getItem(DETAILS_KEY) === "1";
  } catch {
    return false;
  }
}

export function setStreamDetails(on: boolean): void {
  try {
    localStorage.setItem(DETAILS_KEY, on ? "1" : "0");
    unsaved = null;
  } catch {
    unsaved = on;
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useDetailsSwitch(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}
