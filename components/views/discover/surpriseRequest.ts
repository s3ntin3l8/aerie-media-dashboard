// ============================================================
// AERIE — "Surprise me" asked for from elsewhere (the search menu)
// The dialog lives on Discover. Asked for on another page, it waits
// here until Discover is drawn.
// ============================================================

let pending = false;
const listeners = new Set<() => void>();

export function requestSurprise(): void {
  pending = true;
  listeners.forEach((l) => l());
}

/** Calls `open` once for each request, also for one made before this. */
export function onSurpriseRequest(open: () => void): () => void {
  const take = () => {
    if (!pending) return;
    pending = false;
    open();
  };
  listeners.add(take);
  take();
  return () => void listeners.delete(take);
}
