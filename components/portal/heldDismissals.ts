"use client";
// ============================================================
// AERIE — dismissals that are still being saved
// Laid over the list the server sent, so that a card leaves at once and
// a poll that was already under way doesn't bring it back.
// ============================================================
import { useCallback, useMemo, useState } from "react";
import type { Dismissal } from "@/lib/dismissals";

/** What a problem's dismissal is about to be; `entry` null: none. */
export interface DismissalChange {
  key: string;
  entry: Dismissal | null;
}

const NONE: readonly Dismissal[] = [];

export function applyDismissal(list: readonly Dismissal[], { key, entry }: DismissalChange): Dismissal[] {
  const others = list.filter((d) => d.key !== key);
  return entry ? [...others, entry] : others;
}

export function useHeldDismissals(sent: readonly Dismissal[] = NONE) {
  const [held, setHeld] = useState<readonly DismissalChange[]>([]);
  const dismissed = useMemo(() => held.reduce<readonly Dismissal[]>(applyDismissal, sent), [held, sent]);
  /** Show this change until it is let go; a later one for the same problem takes its place. */
  const hold = useCallback((change: DismissalChange) => setHeld((all) => [...all.filter((c) => c.key !== change.key), change]), []);
  const letGo = useCallback((change: DismissalChange) => setHeld((all) => all.filter((c) => c !== change)), []);
  return { dismissed, hold, letGo };
}
