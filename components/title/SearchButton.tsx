"use client";
// "Search automatically" for a title, a season or an episode, and how it went.
import React from "react";
import { Icon } from "@/components/primitives";
import { useSearches } from "@/components/title/SearchProvider";
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import "@/styles/monitoring.css";

export function SearchButton({
  target,
  className,
  of,
  primary = false,
}: {
  target: MonitorTarget;
  className?: string;
  /** An icon alone, named "… for {of}". */
  of?: string;
  primary?: boolean;
}) {
  const { run, start } = useSearches();
  const state = run(target);
  const busy = state?.busy === true;
  const text = busy ? "Searching…" : "Search automatically";
  return (
    <>
      <button
        type="button"
        className={["btn", primary ? "btn-primary" : "btn-secondary", of ? "btn-icon" : className].filter(Boolean).join(" ")}
        aria-busy={busy || undefined}
        aria-label={of ? `${busy ? "Searching" : "Search automatically"} for ${of}` : undefined}
        onClick={() => start(target)}
      >
        <Icon name={busy ? "progress_activity" : "bolt"} size={18} className={busy ? "monitor-spin" : undefined} />
        {!of && ` ${text}`}
      </button>
      <span className="search-note" role="status">
        {state?.note}
      </span>
    </>
  );
}
