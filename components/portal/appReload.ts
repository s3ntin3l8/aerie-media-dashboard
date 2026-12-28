"use client";
// ============================================================
// AERIE — reload for the open app
// The button sits in the top bar, the iframe inside ServiceView.
// ============================================================
const handlers = new Map<string, () => void>();

/** A mounted app view offers to reload itself. Returns the cleanup. */
export function onAppReload(id: string, reload: () => void): () => void {
  handlers.set(id, reload);
  return () => {
    if (handlers.get(id) === reload) handlers.delete(id);
  };
}

export function reloadApp(id: string): void {
  handlers.get(id)?.();
}
