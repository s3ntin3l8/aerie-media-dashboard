"use client";
// ============================================================
// AERIE — the mark behind the chosen entry of a bar, which slides
// Put it first inside the bar. It finds the current, pressed or
// selected entry beside it and lies under it (styles/page-motion.css);
// the bar then gets `data-marked`, so that the entry drops its own
// background. Until then (and without a script) the entry keeps it.
// ============================================================
import React, { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { reducedMotion } from "@/components/hooks/usePresence";

export const SLIDE_MS = 200;
const CHOSEN = ':scope > :is([aria-current="page"], [aria-pressed="true"], [aria-selected="true"])';

export function SlideMark() {
  const ref = useRef<HTMLSpanElement>(null);
  const at = useRef<{ entry: HTMLElement; left: number; width: number } | null>(null);

  const place = useCallback(() => {
    const mark = ref.current;
    const bar = mark?.parentElement;
    if (!mark || !bar) return;
    const entry = bar.querySelector<HTMLElement>(CHOSEN);
    if (!entry || !entry.offsetWidth) {
      mark.hidden = true;
      delete bar.dataset.marked;
      at.current = null;
      return;
    }
    const { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height } = entry;
    Object.assign(mark.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
    mark.hidden = false;
    bar.dataset.marked = "";
    const was = at.current;
    at.current = { entry, left, width };
    // Only another choice slides: new widths (a count that arrived) just take their place.
    if (!was || was.entry === entry || reducedMotion()) return;
    mark.animate?.([{ transform: `translateX(${was.left - left}px) scaleX(${was.width / width})` }, { transform: "none" }], {
      duration: SLIDE_MS,
      easing: getComputedStyle(mark).getPropertyValue("--ease-move").trim() || "ease-in-out",
    });
  }, []);

  // After every render of the bar: that is when the choice changes.
  useLayoutEffect(place);
  // And when the window or a font changes the widths.
  useEffect(() => {
    const bar = ref.current?.parentElement;
    if (!bar || typeof ResizeObserver === "undefined") return;
    const resize = new ResizeObserver(place);
    resize.observe(bar);
    for (const child of bar.children) resize.observe(child);
    return () => resize.disconnect();
  }, [place]);

  return <span ref={ref} className="slide-mark" aria-hidden="true" hidden />;
}
