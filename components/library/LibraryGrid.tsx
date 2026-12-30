"use client";
// The posters, and more of them as the end comes into view; the button does the same by hand.
import React, { useEffect, useRef } from "react";
import { LibraryTile } from "@/components/library/LibraryTile";
import { useLongPress } from "@/components/library/useLongPress";
import { entryKey } from "@/components/library/useLibrary";
import type { Selection } from "@/components/library/useSelection";
import type { DownloadItem } from "@/lib/media/downloadTypes";
import type { LibraryEntry } from "@/lib/media/libraryTypes";

export function LibraryGrid({ items, downloads, phone, selection, canSelect }: { items: LibraryEntry[]; downloads: Map<string, DownloadItem[]>; phone: boolean; selection: Selection; canSelect: boolean }) {
  const press = useLongPress(phone && canSelect, (key) => {
    const entry = items.find((e) => entryKey(e) === key);
    // While selecting, a long press is the same as a tap.
    if (entry && !selection.on) selection.start(entry);
    else if (entry) selection.toggle(entry);
  });
  return (
    <ul className="aerie-lib-grid" data-pressable={(phone && canSelect) || undefined} {...press}>
      {items.map((entry) => {
        const key = entryKey(entry);
        return (
          <li key={key} data-entry={key}>
            <LibraryTile
              entry={entry}
              downloads={downloads.get(key)}
              phone={phone}
              select={selection.on ? { checked: selection.picked.has(key), onToggle: (range) => selection.toggle(entry, range) } : undefined}
            />
          </li>
        );
      })}
    </ul>
  );
}

export function LoadMore({ shown, loading, failed, onMore }: { shown: number; loading: boolean; failed: boolean; onMore: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // After a failure only the button asks again, so that nothing loops.
    if (loading || failed || !button.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((seen) => seen.some((e) => e.isIntersecting) && onMore(), { rootMargin: "600px" });
    observer.observe(button.current);
    return () => observer.disconnect();
  }, [shown, loading, failed, onMore]);

  return (
    <div className="aerie-lib-more">
      {failed && <p role="alert">The next titles couldn’t be read.</p>}
      {/* aria-disabled keeps the focus on it while loading. */}
      <button ref={button} type="button" className="btn btn-tonal" aria-disabled={loading || undefined} onClick={() => !loading && onMore()}>
        {loading ? "Loading…" : "Load more"}
      </button>
    </div>
  );
}
