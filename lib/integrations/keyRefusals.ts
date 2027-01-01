// ============================================================
// AERIE — which services refuse their stored key (server-only, in memory)
// Fed by the calls Aerie makes anyway (serviceClient.ts, qBittorrent's sign-in).
//
// The rule, per service, by address (method + path, numbers left out):
// - A 401 counts from an address that has accepted this key before, or from any
//   address while none has. So a key that is withdrawn shows at once, and an
//   address that always answers 401 next to working ones stays quiet.
// - Any answer that accepts the key clears it. Addresses that answer without a
//   key say nothing (`keyless` on the call).
// - An address that refuses, is followed by a call elsewhere that works, and
//   refuses again, is refusing on its own: it no longer counts.
// - Saving or removing the service forgets everything, and answers to calls
//   made for the earlier settings are ignored.
// ============================================================
import "server-only";

interface KeyState {
  generation: number;
  accepted: Set<string>;
  refusing: Set<string>;
  refusedAt: Map<string, number>;
  /** When the latest accepted call was started. */
  lastAccepted: number;
}

// One per process: Next loads this module once for server actions and once more for route handlers.
const shared = globalThis as typeof globalThis & { __aerieKeyRefusals?: Map<string, KeyState> };
const states = (shared.__aerieKeyRefusals ??= new Map());

function stateOf(id: string): KeyState {
  let state = states.get(id);
  if (!state) {
    state = { generation: 0, accepted: new Set(), refusing: new Set(), refusedAt: new Map(), lastAccepted: 0 };
    states.set(id, state);
  }
  return state;
}

/** Read before the credentials, and handed back with the answer. */
export const keyGeneration = (id: string): number => stateOf(id).generation;

export interface KeyAnswer {
  generation: number;
  address: string;
  accepted: boolean;
  /** `performance.now()` when the call was started. */
  startedAt: number;
  /** A sign-in is about nothing but the key: its refusal always counts. */
  signIn?: boolean;
}

export function noteKeyAnswer(id: string, { generation, address, accepted, startedAt, signIn }: KeyAnswer): void {
  const state = stateOf(id);
  if (generation !== state.generation) return;
  if (accepted) {
    state.accepted.add(address);
    state.refusing.clear();
    state.refusedAt.delete(address);
    state.lastAccepted = Math.max(state.lastAccepted, startedAt);
    return;
  }
  const before = state.refusedAt.get(address);
  if (signIn) state.accepted.add(address);
  else if (before !== undefined && state.lastAccepted > before) state.accepted.delete(address);
  state.refusedAt.set(address, performance.now());
  state.refusing.add(address);
}

export function isKeyRefused(id: string): boolean {
  const state = states.get(id);
  if (!state || state.refusing.size === 0) return false;
  return state.accepted.size === 0 || [...state.refusing].some((a) => state.accepted.has(a));
}

/** The key worked since the service was last saved or Aerie started. "No" can also mean: not asked yet. */
export function isKeyAccepted(id: string): boolean {
  return (states.get(id)?.lastAccepted ?? 0) > 0 && !isKeyRefused(id);
}

export function forgetKeyRefusal(id: string): void {
  const generation = stateOf(id).generation + 1;
  states.delete(id);
  stateOf(id).generation = generation;
}

/** Tests use this between cases; do not call from request paths. */
export function clearKeyRefusals(): void {
  states.clear();
}

/** What an answer is filed under: ids in the path are left out, Tautulli's `cmd` stays in. */
export function keyAddress(method: string, url: string): string {
  const { pathname, searchParams } = new URL(url);
  const cmd = searchParams.get("cmd");
  return `${method} ${pathname.replace(/\/\d+(?=\/|$)/g, "/:id")}${cmd ? `?cmd=${cmd}` : ""}`;
}
