"use client";
// ============================================================
// AERIE — keeps something in the page while it leaves
// Render it while `mounted`, and give it its leaving animation while
// `leaving`. Opened again on the way out, it turns around.
// ============================================================
import { useEffect, useState } from "react";

export const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** `ms` is how long leaving takes. With reduced motion it is gone at once. */
export function usePresence(open: boolean, ms: number): { mounted: boolean; leaving: boolean } {
  const [kept, setKept] = useState(open);
  if (open && !kept) setKept(true);
  // Only something that was open gets here, so this never runs on the server.
  if (!open && kept && reducedMotion()) setKept(false);

  useEffect(() => {
    if (open || !kept) return;
    const timer = setTimeout(() => setKept(false), ms);
    return () => clearTimeout(timer);
  }, [open, kept, ms]);

  return { mounted: open || kept, leaving: !open && kept };
}
