// ============================================================
// AERIE — navigation that doesn't start at a link (shortcuts, command palette)
// (client-only). A page holding unsaved changes is asked first.
// ============================================================
type Ask = (go: () => void) => void;

let ask: Ask | null = null;

/** Until released, `navigate` hands every move to `holder` instead of making it. */
export function holdNavigation(holder: Ask): () => void {
  ask = holder;
  return () => {
    if (ask === holder) ask = null;
  };
}

export function navigate(go: () => void): void {
  if (ask) ask(go);
  else go();
}
