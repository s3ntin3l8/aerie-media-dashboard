"use client";
// The behaviour of a tab row whose open tab is in the address (`?tab=`): arrow
// keys, Home and End move between the tabs. The caller renders the `role="tab"`
// buttons in the order of `ids`, inside the element that gets `ref` and `onKeyDown`.
import React, { useRef } from "react";

function show(id: string) {
  const query = new URLSearchParams(window.location.search);
  query.set("tab", id);
  // Next only tells useSearchParams about a state without its own marks. The unsaved
  // guard's mark has to stay, or Back would no longer be caught.
  const state = window.history.state?.aerieUnsaved ? { aerieUnsaved: true } : null;
  window.history.replaceState(state, "", `${window.location.pathname}?${query}`);
}

export function useTabList(ids: readonly string[], open: string) {
  const ref = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const at = ids.indexOf(open);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: ids.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = (to + ids.length) % ids.length;
    ref.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
    show(ids[next]);
  };
  return { ref, onKeyDown, show };
}
