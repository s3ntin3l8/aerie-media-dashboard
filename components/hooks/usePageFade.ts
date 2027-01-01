// ============================================================
// AERIE — a new page fades in
// A fade of the page's box, which stays in the page: nothing in it is
// remounted and the scroll position stays. Only a change of the path
// fades, so the first load and a page that Next streams in fade once
// at most. React's <ViewTransition> is not used: it pictures the whole
// window (an open app too), plays for every Suspense reveal and server
// action, and not for Back.
// ============================================================
import { useLayoutEffect, useRef } from "react";
import { reducedMotion } from "@/components/hooks/usePresence";

export const PAGE_FADE_MS = 160;

/** `still` is for a page that holds an embedded app: it must not fade. */
export function usePageFade(pathname: string, still: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useRef(pathname);
  useLayoutEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    if (still || reducedMotion()) return;
    ref.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: PAGE_FADE_MS, easing: "ease-out" });
  }, [pathname, still]);
  return ref;
}
