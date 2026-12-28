"use client";
import { useSyncExternalStore } from "react";

const never = () => () => {};

/**
 * False on the server and in the first client render, true afterwards. Anything that depends on
 * the browser's clock or timezone waits for it, so both renders are the same.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(never, () => true, () => false);
}
