"use client";
// ============================================================
// AERIE — client data provider
// Seeded by a server-rendered Snapshot, then polls /api/snapshot
// so now-playing / status stay live without a full navigation.
// `useRefresh()` lets mutations (admin modals) pull fresh data now.
//
// Adaptive polling: 3 s while streams are active (fast pause/resume
// detection), 12 s when idle. Each request names the answer we have
// (`If-None-Match`); a 304 says it still holds, and counts as that
// answer coming once more.
//
// The snapshot lives in a store (snapshotStore.ts), not in context, so
// a component reading it with `useSnapshot()` redraws only when its own
// part changed. Parts are shared between answers: never change one in
// place.
// ============================================================
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createSelection, createSnapshotStore, type ClientData, type SnapshotStore } from "@/components/portal/snapshotStore";
import { useReportAccess, type ViewerAccess } from "@/components/portal/viewerAccess";
import type { Snapshot } from "@/lib/data/snapshot";
import { reportUnanswered } from "@/lib/offline/connection";

export type { ClientData };

const POLL_ACTIVE_MS = 3_000;
const POLL_IDLE_MS = 12_000;

const StoreCtx = createContext<SnapshotStore | null>(null);
const RefreshCtx = createContext<() => void>(() => {});

function useStore(hook: string): SnapshotStore {
  const store = useContext(StoreCtx);
  if (!store) throw new Error(`${hook} must be used within <DataProvider>`);
  return store;
}

/** The whole snapshot: redraws on every answer that differs in anything. Prefer `useSnapshot()` for a field or two. */
export function useData(): ClientData {
  const store = useStore("useData");
  return useSyncExternalStore(store.subscribe, () => store.get().client, () => store.initial.client);
}

/** What `select` picks or works out from the snapshot. Redraws only when that changed (compared deeply). */
export function useSnapshot<T>(select: (s: ClientData) => T): T {
  const store = useStore("useSnapshot");
  const [selection] = useState(() => createSelection<T>());
  // An inline `select` makes new readers with each draw. That is fine: they compare with what was drawn last.
  const now = useMemo(() => selection.reader(() => store.get().client, select), [selection, store, select]);
  const initially = useMemo(() => selection.reader(() => store.initial.client, select), [selection, store, select]);
  const value = useSyncExternalStore(store.subscribe, now, initially);
  useEffect(() => selection.drew(value), [selection, value]);
  return value;
}

/** Epoch ms of the newest good answer. With a stream's id: when its position was last news, the
 *  time to count its progress from (an answer that repeats the position must not set a bar back). */
export function useSnapshotTime(streamId?: string): number {
  const store = useStore("useSnapshotTime");
  const read = ({ fetchedAt, positionsAt }: ReturnType<SnapshotStore["get"]>) =>
    streamId === undefined ? fetchedAt : (positionsAt.get(streamId) ?? fetchedAt);
  return useSyncExternalStore(store.subscribe, () => read(store.get()), () => read(store.initial));
}

/** Force an immediate snapshot refetch (after a mutation). */
export function useRefresh(): () => void {
  return useContext(RefreshCtx);
}

/** Optimistically update the local snapshot without a network round-trip. */
export function usePatchData(): (patch: (s: Snapshot) => Snapshot) => void {
  return useStore("usePatchData").patch;
}

export function DataProvider({ initial, initialStale = false, children }: { initial: Snapshot; initialStale?: boolean; children: React.ReactNode }) {
  const [store] = useState(() => createSnapshotStore(initial));
  const reportAccess = useReportAccess();
  /** The newest answer and its tag. */
  const heldRef = useRef<{ tag: string | null; next: Snapshot; viewer?: ViewerAccess } | null>(null);

  // Stable refs so callbacks never go stale without re-creating intervals
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  // fetchRef breaks the scheduleNext ↔ fetchSnapshot circular dependency
  const fetchRef = useRef<() => Promise<void>>(async () => {});

  const scheduleNext = useCallback(() => {
    if (timerRef.current != null) clearTimeout(timerRef.current);
    const delay = store.get().data.activeStreams > 0 ? POLL_ACTIVE_MS : POLL_IDLE_MS;
    timerRef.current = setTimeout(() => {
      if (!document.hidden) void fetchRef.current();
    }, delay);
  }, [store]);

  const fetchSnapshot = useCallback(async () => {
    // Abort any in-flight request so unmount/stale responses can't update state.
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const tag = heldRef.current?.tag;
      const res = await fetch("/api/snapshot", { cache: "no-store", signal: ac.signal, ...(tag && { headers: { "If-None-Match": tag } }) });
      if (res.status === 401) { scheduleNext(); return; }
      const unchanged = res.status === 304 && heldRef.current !== null;
      if (!unchanged) {
        if (!res.ok) { reportUnanswered(); scheduleNext(); return; }
        const { viewer, ...next } = (await res.json()) as Snapshot & { viewer?: ViewerAccess };
        heldRef.current = { tag: res.headers.get("ETag"), next, viewer };
      }
      // Also after a 304: what was patched or reported since then gives way to what the server says.
      const { next, viewer } = heldRef.current!;
      if (viewer) reportAccess(viewer);
      // A failed request read arrives as an empty list; keep what we have. A successful
      // empty read is the real list (e.g. a member cancelled their only request).
      store.answer(next.requestsOk ? next : { ...next, requests: store.get().data.requests });
      scheduleNext();
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      /* keep last good snapshot, retry on next schedule */
      reportUnanswered();
      scheduleNext();
    }
  }, [store, scheduleNext, reportAccess]);

  // Keep fetchRef current so scheduleNext's setTimeout always calls the latest version.
  // useLayoutEffect runs synchronously after render, before any timers fire.
  useLayoutEffect(() => {
    fetchRef.current = fetchSnapshot;
  });

  // Kick off polling and re-fetch immediately when tab becomes visible
  useEffect(() => {
    // The server served a stale/last-known snapshot (a fresh one would have blocked the
    // shell on a cold upstream). Pull fresh data right away instead of waiting a full poll.
    if (initialStale) void fetchSnapshot();
    scheduleNext();

    const onVisible = () => {
      if (!document.hidden) void fetchSnapshot();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      if (timerRef.current != null) clearTimeout(timerRef.current);
      abortRef.current?.abort();
    };
  }, [fetchSnapshot, scheduleNext, initialStale]);

  return (
    <RefreshCtx.Provider value={fetchSnapshot}>
      <StoreCtx.Provider value={store}>{children}</StoreCtx.Provider>
    </RefreshCtx.Provider>
  );
}
