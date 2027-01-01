"use client";
// ============================================================
// AERIE — placeholders while something loads (styles/motion.css)
// `Skeleton` is one grey shape; `Loading` wraps a group of them and
// says once what is loading.
// ============================================================
import React, { useEffect, useState } from "react";

/** An answer that comes sooner than this shows no placeholder at all. */
export const LOADING_DELAY_MS = 150;

type Size = number | string;

/** False until LOADING_DELAY_MS have passed. */
export function useLate(): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), LOADING_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  return late;
}

/** A number is in pixels. */
export function Skeleton({ w, h, radius }: { w?: Size; h?: Size; radius?: Size }) {
  return <span className="aerie-skeleton" aria-hidden="true" style={{ width: w, height: h, borderRadius: radius }} />;
}

/** A line of text to come: as tall as the line it stands in for (styles/motion.css). */
export function SkeletonLine({ w }: { w: Size }) {
  return (
    <span className="aerie-line">
      <Skeleton w={w} h="0.7lh" />
    </span>
  );
}

/**
 * Only shapes belong inside: all of it is hidden from screen readers, so no heading, link or button.
 * `hold` keeps the shapes' room, unseen, until they show, so that nothing moves then.
 * Without a `label` something else says what is loading.
 */
export function Loading({ label, hold, children }: { label?: string; hold?: boolean; children?: React.ReactNode }) {
  const shown = useLate();
  // The status is there from the start, still empty: screen readers announce what changes in it.
  return (
    <>
      {label && <span className="sr-only" role="status">{shown && label}</span>}
      {(shown || hold) && (
        <div aria-hidden="true" style={shown ? undefined : { visibility: "hidden" }}>
          {children}
        </div>
      )}
    </>
  );
}
