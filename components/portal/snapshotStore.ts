// ============================================================
// AERIE — where the browser keeps the snapshot
// Outside React state, so that an answer redraws only the components
// whose part of it changed (useSnapshot() in DataProvider.tsx).
// Parts that stayed equal keep their objects (lib/data/share.ts).
// ============================================================
import { share } from "@/lib/data/share";
import type { Snapshot } from "@/lib/data/snapshot";
import type { NowPlaying, Service } from "@/lib/types";

/**
 * What components read: the snapshot with `services` narrowed to **active-only**
 * (inactive services are fully disabled — hidden from every consumer) plus `allServices`,
 * the full list including inactive rows, which only the Admin management surfaces read.
 * Filtering here is the single chokepoint that enforces "fully disable" uniformly.
 */
export type ClientData = Snapshot & { allServices: Service[] };

export interface SnapshotState {
  /** As the server sent it, so polling and patches work on the full list. */
  data: Snapshot;
  client: ClientData;
  /** Epoch ms of the newest good answer. */
  fetchedAt: number;
  /** Per stream id: when its position was last news. */
  positionsAt: ReadonlyMap<string, number>;
}

export interface SnapshotStore {
  /** What the server rendered, for hydration. */
  initial: SnapshotState;
  get: () => SnapshotState;
  subscribe: (listener: () => void) => () => void;
  /** A good answer. The same one again (a 304) undoes a patch the server knows nothing of. */
  answer: (next: Snapshot) => void;
  patch: (change: (s: Snapshot) => Snapshot) => void;
}

const clientData = (data: Snapshot): ClientData => ({ ...data, allServices: data.services, services: data.services.filter((s) => s.active) });

const POSITION = ["title", "ep", "dur", "pos", "paused"] as const;

/** A stream that reports the position we already have keeps its old time: the bar has moved on since. */
function positionTimes(before: SnapshotState, streams: readonly NowPlaying[] = [], now: number): ReadonlyMap<string, number> {
  const old = new Map(before.data.nowPlaying?.map((s) => [s.id, s]));
  return new Map(
    streams.map((s) => {
      const was = old.get(s.id);
      const same = was && POSITION.every((key) => was[key] === s[key]);
      return [s.id, same ? (before.positionsAt.get(s.id) ?? before.fetchedAt) : now];
    }),
  );
}

export function createSnapshotStore(data: Snapshot): SnapshotStore {
  const initial: SnapshotState = { data, client: clientData(data), fetchedAt: Date.now(), positionsAt: new Map() };
  let state = initial;
  const listeners = new Set<() => void>();
  const set = (next: Snapshot, more?: Pick<SnapshotState, "fetchedAt" | "positionsAt">) => {
    const shared = share(state.data, next);
    const client = shared === state.data ? state.client : share(state.client, clientData(shared));
    state = { ...state, ...more, data: shared, client };
    listeners.forEach((listener) => listener());
  };
  return {
    initial,
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    answer: (next) => {
      const now = Date.now();
      set(next, { fetchedAt: now, positionsAt: positionTimes(state, next.nowPlaying, now) });
    },
    patch: (change) => set(change(state.data)),
  };
}

/** What one `useSnapshot()` reads. A selection that equals the one drawn last is that same object. */
export function createSelection<T>() {
  let drawn: T | undefined;
  return {
    drew: (value: T) => {
      drawn = value;
    },
    /** Reads a snapshot once, however often it is asked. */
    reader: (from: () => ClientData, select: (s: ClientData) => T) => {
      let seen: { data: ClientData; value: T } | undefined;
      return (): T => {
        const data = from();
        if (seen?.data !== data) seen = { data, value: share(seen ? seen.value : drawn, select(data)) };
        return seen.value;
      };
    },
  };
}
