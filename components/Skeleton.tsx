"use client";
// ============================================================
// AERIE — placeholders while something loads (styles/motion.css)
// `Skeleton` is one grey shape; `Loading` wraps a group of them and
// says once what is loading. Without a `label` it says nothing:
// for one of many shapes, where something else says it.
// ============================================================
import React, { useEffect, useState } from "react";

/** An answer that comes sooner than this shows no placeholder at all. */
export const LOADING_DELAY_MS = 150;

type Size = number | string;

/** A number is in pixels. */
export function Skeleton({ w, h, radius }: { w?: Size; h?: Size; radius?: Size }) {
  return <span className="aerie-skeleton" aria-hidden="true" style={{ width: w, height: h, borderRadius: radius }} />;
}

/** Only shapes belong inside: all of it is hidden from screen readers, so no heading, link or button. */
export function Loading({ label, children }: { label?: string; children?: React.ReactNode }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), LOADING_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  // The status is there from the start, still empty: screen readers announce what changes in it.
  return (
    <>
      {label && <span className="sr-only" role="status">{shown && label}</span>}
      {shown && <div aria-hidden="true">{children}</div>}
    </>
  );
}
