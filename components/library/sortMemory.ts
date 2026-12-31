"use client";
// ============================================================
// AERIE — the library's last chosen order, a setting of this device
// An `aerie.` key, so it goes at sign-out and when someone else signs
// in. Without storage nothing is remembered.
// ============================================================
import { useSyncExternalStore } from "react";
import { LIBRARY_SORTS, type LibrarySort } from "@/lib/media/libraryTypes";

export const SORT_KEY = "aerie.librarySort";

function read(): LibrarySort | null {
  try {
    const kept = localStorage.getItem(SORT_KEY);
    return LIBRARY_SORTS.find((s) => s === kept) ?? null;
  } catch {
    return null;
  }
}

export function rememberSort(sort: LibrarySort): void {
  try {
    localStorage.setItem(SORT_KEY, sort);
  } catch {
    // Then the order is only in the address.
  }
}

/** Nothing to listen to: a choice also changes the address, which renders again. */
const subscribe = () => () => {};

/** `undefined` on the server and while hydrating: nothing may be read for an order yet. */
export function useRememberedSort(): LibrarySort | null | undefined {
  return useSyncExternalStore<LibrarySort | null | undefined>(subscribe, read, () => undefined);
}
