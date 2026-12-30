"use client";
// ============================================================
// AERIE — which titles of the library are selected
// Kept while loading more and across searches and chips, so that
// titles can be collected; the bar says how many aren't shown.
// ============================================================
import { useCallback, useEffect, useRef, useState } from "react";
import { entryKey } from "@/components/library/useLibrary";
import type { LibraryEntry } from "@/lib/media/libraryTypes";

export interface Selection {
  /** The page is in "Select" mode. */
  on: boolean;
  picked: ReadonlyMap<string, LibraryEntry>;
  start: (first?: LibraryEntry) => void;
  stop: () => void;
  /** Select or unselect one; with `range`, select everything from the last one to this one. */
  toggle: (entry: LibraryEntry, range?: boolean) => void;
  selectShown: () => void;
  /** Unselect these, e.g. what was changed. */
  drop: (keys: string[]) => void;
}

export function useSelection(shown: LibraryEntry[], allowed: boolean): Selection {
  const [on, setOn] = useState(false);
  const [picked, setPicked] = useState<ReadonlyMap<string, LibraryEntry>>(new Map());
  const anchor = useRef<string | null>(null);
  const items = useRef(shown);
  useEffect(() => {
    items.current = shown;
  });

  const start = useCallback((first?: LibraryEntry) => {
    setOn(true);
    if (!first) return;
    anchor.current = entryKey(first);
    setPicked((now) => new Map(now).set(entryKey(first), first));
  }, []);
  const stop = useCallback(() => {
    setOn(false);
    setPicked(new Map());
    anchor.current = null;
  }, []);
  const toggle = useCallback((entry: LibraryEntry, range?: boolean) => {
    const key = entryKey(entry);
    const from = items.current.findIndex((e) => entryKey(e) === anchor.current);
    const to = items.current.findIndex((e) => entryKey(e) === key);
    const span = range && from >= 0 && to >= 0 ? items.current.slice(Math.min(from, to), Math.max(from, to) + 1) : null;
    anchor.current = key;
    setPicked((now) => {
      const next = new Map(now);
      if (span) for (const e of span) next.set(entryKey(e), e);
      else if (!next.delete(key)) next.set(key, entry);
      return next;
    });
  }, []);
  const selectShown = useCallback(() => {
    setPicked((now) => {
      const next = new Map(now);
      for (const e of items.current) next.set(entryKey(e), e);
      return next;
    });
  }, []);
  const drop = useCallback((keys: string[]) => {
    setPicked((now) => {
      const next = new Map(now);
      for (const k of keys) next.delete(k);
      return next;
    });
  }, []);

  return { on: on && allowed, picked, start, stop, toggle, selectShown, drop };
}
