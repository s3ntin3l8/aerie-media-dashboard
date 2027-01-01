"use client";
// ============================================================
// AERIE — a picture fades in once it has loaded (styles/motion.css)
// One the browser already has is never hidden, so it appears at
// once. Set on the element itself: nothing renders again.
// ============================================================
import { useLayoutEffect, type RefObject, type SyntheticEvent } from "react";

const shown = (e: SyntheticEvent<HTMLImageElement>) => e.currentTarget.removeAttribute("data-waiting");

/** Gives the <img> its `onLoad`. */
export function useFadeIn(ref: RefObject<HTMLImageElement | null>, src: string | undefined) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.complete) el.removeAttribute("data-waiting");
    else {
      el.setAttribute("data-fade", "");
      el.setAttribute("data-waiting", "");
    }
  }, [ref, src]);
  return shown;
}
